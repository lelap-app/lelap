// Run by check-web-text.mjs. Fails when the web app's Content-Security-Policy would keep in-app add-ons from starting, or when
// the sandbox lets more than its own script run. The add-on frame is a `srcdoc` one, which inherits
// the app's policy: every inline script in it needs its hash there. The page script also runs here,
// with a stand-in for the browser's worker.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import { webSandboxPage } from '../src/sandbox/page.ts';
import { securityHeaders } from './web-headers.mjs';

const csp = securityHeaders()['Content-Security-Policy'];
const policy = new Map(
  csp.split('; ').map((directive) => {
    const [name, ...sources] = directive.split(' ');
    return [name, sources];
  }),
);
const scripts = [...webSandboxPage.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
assert.equal(scripts.length, 1, 'the sandbox page has one script');
const [script] = scripts;
const hash = `'sha256-${createHash('sha256').update(script).digest('base64')}'`;
assert.deepEqual(
  policy.get('script-src'),
  ["'self'", "'wasm-unsafe-eval'", hash],
  'script-src allows this origin, WebAssembly and the sandbox script by its hash, nothing else',
);
assert.ok(policy.get('worker-src').includes('blob:'), 'the add-on runs in a worker from a blob');

const host = readFileSync(new URL('../src/sandbox/SandboxHost.web.tsx', import.meta.url), 'utf8');
assert.match(host, /srcDoc: webSandboxPage,/, 'the frame gets the page whose script is allowed');
assert.match(host, /sandbox: 'allow-scripts',/, 'the frame keeps an origin of its own');

/** Runs the page script in a stand-in window; `send` is a message from `source`. */
function open(origin) {
  const said = [];
  const workers = [];
  const listeners = new Set();
  const parent = { postMessage: (text) => said.push(JSON.parse(text)) };
  const window = {
    origin,
    parent,
    addEventListener: (_, listener) => listeners.add(listener),
    removeEventListener: (_, listener) => listeners.delete(listener),
  };
  window.self = window.window = window;
  vm.runInNewContext(script, {
    self: window,
    window,
    document: { addEventListener: () => {} },
    URL: { createObjectURL: (blob) => blob },
    // Called with `new`, as the page does.
    Blob: function (parts) {
      this.text = parts.join('');
    },
    Worker: class {
      got = [];
      constructor(blob) {
        this.text = blob.text;
        workers.push(this);
      }
      postMessage(data) {
        this.got.push(data);
      }
      terminate() {}
    },
  });
  const send = (data, source = parent) => {
    for (const listener of [...listeners]) listener({ data, source });
  };
  return { said, workers, send };
}

const CODE = 'addon({ manifest: {} }); // $& </script>';
const call = JSON.stringify({ t: 'call', id: 'c1', path: 'manifest.json' });

// In the app's own page, where the hash would allow it too, it does nothing.
const inApp = open('https://listen.example');
inApp.send(CODE);
assert.equal(inApp.workers.length, 0, 'no add-on code outside a frame of its own origin');

const box = open('null');
box.send(CODE, {});
assert.equal(box.workers.length, 0, 'code only from the page around the frame');
box.send(CODE);
assert.equal(box.workers.length, 1);
const [worker] = box.workers;
assert.ok(worker.text.endsWith(CODE), 'the code reaches the worker unchanged');
worker.onmessage({ data: '{"t":"started"}' });
assert.deepEqual(box.said, [{ t: 'ready', isolated: true }]);
box.send(call);
assert.deepEqual(worker.got, [call]);

// Code that throws as it loads never runs in the page; calls are told why.
const broken = open('null');
broken.send('throw 1');
broken.workers[0].onerror({ message: 'Uncaught 1' });
broken.send(call);
assert.deepEqual(broken.said, [
  { t: 'ready', isolated: true },
  { t: 'result', id: 'c1', status: 500, body: { error: 'Uncaught 1' } },
]);
