// The page an in-app add-on runs in (M38). Its content policy allows inline scripts and a worker
// made from them, and nothing else: no network, no frames, no storage beyond the page. The
// add-on reaches the outside only through `lelap.fetch`, which asks the app, and the app fetches
// only from the hosts the add-on declared. The bootstrap answers the same routes as a web add-on.
//
// Since M57 the add-on's code runs in a worker inside the page. A worker can't navigate, open a
// window or add an element, so a server's settings, which reach `library`, `place`, `signin` and
// `locate` calls (since M61 a scrobbler's `scrobble` calls, and since M66 every call of an add-on set up
// with settings) as `settings`, can't leave in an address either. Where a worker can't start, the code runs in the
// page as before and the app never hands it settings (`isolated: false`). On the web it never runs
// in the page: there the frame inherits the app's own content policy, which allows exactly this
// script, by its hash, and no other (see webSandboxPage).

const ADDON_SIDE = `
(function (post) {
  var pending = {};
  var seq = 0;
  var def = null;
  self.addon = function (d) { def = d; };
  self.lelap = {
    fetch: function (url, init) {
      return new Promise(function (resolve, reject) {
        var id = 'f' + (++seq);
        pending[id] = { resolve: resolve, reject: reject };
        post({ t: 'fetch', id: id, url: String(url), init: init ? {
          method: init.method, headers: init.headers,
          body: typeof init.body === 'string' ? init.body : undefined
        } : undefined });
      });
    }
  };
  var dec = function (s) { try { return decodeURIComponent(s); } catch (e) { return s; } };
  var route = function (path) {
    var clean = path.replace(/^\\/+/, '');
    if (clean === 'manifest.json') return { resource: 'manifest' };
    if (!/\\.json$/.test(clean)) return null;
    var p = clean.slice(0, -5).split('/');
    var types = ['audiobook', 'podcast', 'episode'];
    if (p.length < 3 || types.indexOf(dec(p[1])) < 0) return null;
    var r = { resource: p[0], type: dec(p[1]), id: dec(p[2]) };
    if (p[0] === 'catalog') {
      var extra = {};
      (p[3] || '').split('&').forEach(function (pair) {
        if (!pair) return;
        var at = pair.indexOf('=');
        extra[dec(at < 0 ? pair : pair.slice(0, at))] = at < 0 ? '' : dec(pair.slice(at + 1));
      });
      r.extra = extra;
      return p.length <= 4 ? r : null;
    }
    return p.length === 3 ? r : null;
  };
  var handle = function (id, path, settings, place, signin, events, library, locate, appProtocol) {
    Promise.resolve().then(function () {
      if (!def) throw new Error('The file never called addon({...}).');
      var r = route(path);
      if (!r) return { status: 404, body: { error: 'Not found' } };
      if (r.resource === 'manifest') return { status: 200, body: def.manifest };
      var h = def[r.resource];
      if (typeof h !== 'function') return { status: 404, body: { error: 'Not found' } };
      // Revision 9: every call gets the settings the app hands it, as library calls always did.
      r.settings = Object.freeze(settings || {});
      if (r.resource === 'scrobble') r.events = events || [];
      if (r.resource === 'library') r.library = Object.freeze(library || {});
      if (r.resource === 'place') r.place = place || null;
      if (r.resource === 'signin') r.signin = signin || {};
      if (r.resource === 'locate') r.locate = locate || { files: [] };
      // Revision 15: the app's own revision, for an add-on that declares 15 or higher.
      if (typeof appProtocol === 'number') r.appProtocol = appProtocol;
      return Promise.resolve(h(r)).then(function (b) {
        return b == null ? { status: 404, body: { error: 'Not found' } } : { status: 200, body: b };
      });
    }).then(function (res) {
      post({ t: 'result', id: id, status: res.status, body: res.body });
    }, function (err) {
      // An error may name its status, such as 401 for a login to enter again.
      var status = err && typeof err.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status : 500;
      var body = { error: String((err && err.message) || err) };
      // A wait the add-on asks for, in seconds, such as from its service's Retry-After.
      if (err && typeof err.retryAfter === 'number' && err.retryAfter >= 0) body.retryAfter = err.retryAfter;
      post({ t: 'result', id: id, status: status, body: body });
    });
  };
  self.__lelapReceive = function (data) {
    var m;
    try { m = JSON.parse(typeof data === 'string' ? data : ''); } catch (x) { return; }
    if (m.t === 'fetched') {
      var p = pending[m.id];
      if (!p) return;
      delete pending[m.id];
      if (m.error) { p.reject(new Error(m.error)); return; }
      var headers = m.headers || {};
      p.resolve({
        ok: m.status >= 200 && m.status < 300,
        status: m.status,
        headers: { get: function (k) { return headers[String(k).toLowerCase()] || null; } },
        text: function () { return Promise.resolve(m.text); },
        json: function () { return Promise.resolve(JSON.parse(m.text)); }
      });
    } else if (m.t === 'call') {
      handle(m.id, m.path, m.settings, m.place, m.signin, m.events, m.library, m.locate, m.appProtocol);
    }
  };
  self.onerror = function (msg) { post({ t: 'log', message: String(msg) }); };
})
`;

// Runs first in the worker: whatever reaches the network or another context goes, on the global
// and up its prototypes, in case a browser doesn't hand the page's content policy to the worker.
// `lelap.fetch` stays the only way out.
const LOCKDOWN = `
(function () {
  ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'importScripts',
   'Worker', 'SharedWorker', 'BroadcastChannel', 'caches', 'indexedDB'].forEach(function (name) {
    for (var o = self; o; o = Object.getPrototypeOf(o)) {
      if (Object.prototype.hasOwnProperty.call(o, name)) {
        try { Object.defineProperty(o, name, { value: undefined, writable: false, configurable: false }); } catch (e) {}
      }
    }
    try { Object.defineProperty(self, name, { value: undefined, writable: false, configurable: false }); } catch (e) {}
  });
})();
`;

// The page's own script, a function of the add-on's code: starts the worker and passes messages both
// ways. `LOCKDOWN_TEXT` and `ADDON_SIDE_TEXT` are replaced with string literals. With `workerOnly`,
// code that doesn't start in a worker doesn't run at all, and every call is told why.
const PAGE_SIDE = `
(function (code, workerOnly) {
  var toApp = function (text) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
    else window.parent.postMessage(text, '*');
  };
  var ready = function (isolated) { toApp(JSON.stringify({ t: 'ready', isolated: isolated })); };
  var addonSide = ADDON_SIDE_TEXT;
  var worker = null;
  var refused = null;
  var inPage = function (why) {
    // No worker here: the add-on runs in the page, as before M57, and the app hands it no settings.
    worker = null;
    if (workerOnly) {
      refused = String(why || 'The add-on did not start.');
      ready(true);
      return;
    }
    window.__lelapToApp = function (m) { toApp(JSON.stringify(m)); };
    var run = function (text) {
      var s = document.createElement('script');
      s.textContent = text;
      document.body.appendChild(s);
    };
    // Said first: the app takes the first word, and code in the page could claim otherwise.
    ready(false);
    run(addonSide + '(window.__lelapToApp);');
    run(code);
  };
  try {
    worker = new Worker(URL.createObjectURL(new Blob([
      LOCKDOWN_TEXT + addonSide + '(function (m) { self.postMessage(JSON.stringify(m)); });\\n' +
      'self.onmessage = function (e) { self.__lelapReceive(e.data); };\\n' +
      // After the add-on's code ran, or threw.
      'setTimeout(function () { self.postMessage(JSON.stringify({ t: "started" })); }, 0);\\n' +
      code
    ], { type: 'text/javascript' })));
  } catch (e) {
    worker = null;
  }
  if (worker) {
    var started = false;
    // Held until the worker has started: the add-on's own code runs first and could otherwise say
    // ready, isolated, then throw and land in the page with the app handing it settings.
    var early = [];
    worker.onmessage = function (e) {
      // Nothing more once the code moved to the page (\`worker\` is null then).
      if (typeof e.data !== 'string' || !worker) return;
      if (!started) {
        if (e.data !== '{"t":"started"}') { early.push(e.data); return; }
        started = true;
        ready(true);
        early.splice(0).forEach(toApp);
        return;
      }
      toApp(e.data);
    };
    // A worker refused later, or code that doesn't load in it: fail fast, in the page.
    worker.onerror = function (e) {
      if (started || !worker) return;
      early = [];
      worker.terminate();
      inPage(e && e.message);
    };
  } else {
    inPage();
  }
  var fromApp = function (e) {
    if (typeof e.data !== 'string') return;
    // On the web only the app's page may talk to this one.
    if (!window.ReactNativeWebView && e.source !== window.parent) return;
    if (worker) worker.postMessage(e.data);
    else if (refused !== null) {
      var m;
      try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.t === 'call') toApp(JSON.stringify({ t: 'result', id: m.id, status: 500, body: { error: refused } }));
    }
    else if (window.__lelapReceive) window.__lelapReceive(e.data);
  };
  window.addEventListener('message', fromApp);
  document.addEventListener('message', fromApp);
})
`;

// A JavaScript string inside an inline script: `<` is escaped so nothing closes the element.
const literal = (text: string) => JSON.stringify(text).replace(/</g, '\\u003c');

// Functions as replacements, so `$&` and friends in the code stay as they are.
const pageSide = PAGE_SIDE.replace('LOCKDOWN_TEXT', () => literal(LOCKDOWN)).replace(
  'ADDON_SIDE_TEXT',
  () => literal(ADDON_SIDE),
);

const closedPage = (script: string) => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; worker-src blob:; form-action 'none'; base-uri 'none'">
</head><body><script>${script}</script>
</body></html>`;

/** The add-on's code inside a closed page, for Android's WebViews. */
export const sandboxPage = (code: string): string =>
  closedPage(`${pageSide}(${literal(code)}, false);`);

/**
 * The web's page script. It is the same for every add-on, whose code comes as the first message, so
 * the app's content policy can allow it by its hash (`scripts/web-headers.mjs`): a `srcdoc` frame
 * inherits the policy of the page around it. It does nothing outside a frame with an origin of its
 * own, so the hash lets nothing run in the app's page.
 */
export const WEB_SANDBOX_SCRIPT = `
(function () {
  if (self.origin !== 'null' || window.parent === window) return;
  var first = function (e) {
    if (e.source !== window.parent || typeof e.data !== 'string') return;
    window.removeEventListener('message', first);
    start(e.data, true);
  };
  var start = ${pageSide.trim()};
  window.addEventListener('message', first);
})();
`;

/** The web's page: the host sends it the add-on's code once it has loaded. */
export const webSandboxPage = closedPage(WEB_SANDBOX_SCRIPT);
