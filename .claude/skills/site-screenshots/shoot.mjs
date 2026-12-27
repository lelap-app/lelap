// Makes reference shots of the real app from a demo library, to keep the landing page's drawn
// mock-ups faithful. See SKILL.md next to this file.
//
//   node .claude/skills/site-screenshots/shoot.mjs [--reuse-export] [--lang en|ms] [--debug] [--out dir]
//   node .claude/skills/site-screenshots/shoot.mjs --store   # the Play and F-Droid listing's pictures
//
// It exports the web app pointed at a local demo add-on, serves both from one local port, drives a
// headless Chrome with a fresh profile through the app, and writes PNG files to the work folder.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { launchChrome } from './chrome.mjs';
import {
  COVER_KEYS,
  coverSource,
  demoLibrary,
  phoneBooks,
  LANGUAGES,
  PODCASTS,
} from './library.mjs';
import { PICTURE, picturePage, PICTURES, SCREEN } from './store.mjs';

const { values: args } = parseArgs({
  options: {
    'reuse-export': { type: 'boolean', default: false },
    lang: { type: 'string', multiple: true },
    debug: { type: 'boolean', default: false },
    store: { type: 'boolean', default: false },
    port: { type: 'string', default: '8197' },
    work: { type: 'string', default: join(tmpdir(), 'lelap-site-screenshots') },
    out: { type: 'string' },
  },
});

const ROOT = resolve(import.meta.dirname, '../../..');
const APP = join(ROOT, 'apps/app');
const SITE = join(ROOT, 'apps/site');
const WORK = resolve(args.work);
const STORE = args.store;
// The store's pictures live with the listing's text, where F-Droid and the Play upload read them.
const LISTING = join(ROOT, 'fastlane/metadata/android/en-US/images');
// References only: the site draws its pictures, so these never go into the repository.
const OUT = resolve(args.out ?? (STORE ? LISTING : join(WORK, 'shots')));
const WEB = join(WORK, 'web');
const PORT = Number(args.port);
const ORIGIN = `http://localhost:${PORT}`;
// A large phone in portrait (Pixel 10 Pro XL, 448 × 997 dp), the shape of the site's phone frame.
const PHONE = { width: 448, height: 997, scale: 2 };
const FONTS = {
  'space-grotesk.woff2':
    '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2',
  'inter.woff2': '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
};

const { ACCENTS, THEMES } = await import(join(ROOT, 'packages/core/src/themes.ts'));

const log = (...line) => console.log('·', ...line);

// 1. The web app, built against the demo add-on. The build bakes these in; nothing points at lelap.app.
function exportApp() {
  if (args['reuse-export'] && existsSync(join(WEB, 'index.html'))) return log('reusing', WEB);
  log('exporting the web app (a minute or two)');
  const off = `${ORIGIN}/off`;
  execFileSync('pnpm', ['exec', 'expo', 'export', '--platform', 'web', '--output-dir', WEB], {
    cwd: APP,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      ...process.env,
      // Every other host the app derives from the domain: `.invalid` never resolves.
      EXPO_PUBLIC_LELAP_DOMAIN: 'demo.invalid',
      EXPO_PUBLIC_LELAP_UPDATES: off,
      EXPO_PUBLIC_LELAP_ADDONS: `${ORIGIN}/demo/manifest.json`,
      EXPO_PUBLIC_LELAP_PROXY: `${ORIGIN}/proxy`,
      EXPO_PUBLIC_LELAP_SYNC: off,
      EXPO_PUBLIC_LELAP_DOWNLOADS: off,
    },
  });
}

// 2. Silent audio: a WAV of any length, made on the fly so nothing large is written or kept.
const RATE = 8000;
function wavHeader(bytes) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + bytes, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE, 28);
  h.writeUInt16LE(1, 32);
  h.writeUInt16LE(8, 34); // 8-bit, where 128 is silence
  h.write('data', 36);
  h.writeUInt32LE(bytes, 40);
  return h;
}

function sendSilence(req, res, durationMs) {
  const data = Math.round((durationMs / 1000) * RATE);
  const total = 44 + data;
  if (!Number.isFinite(data) || data <= 0) return res.writeHead(404).end();
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  const start = range ? Number(range[1]) : 0;
  const end = range && range[2] ? Math.min(Number(range[2]), total - 1) : total - 1;
  if (start >= total || end < start) {
    return res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end();
  }
  const body = Buffer.alloc(end - start + 1, 128);
  if (start < 44) wavHeader(data).copy(body, 0, start, Math.min(44, end + 1));
  res.writeHead(range ? 206 : 200, {
    'Content-Type': 'audio/wav',
    'Accept-Ranges': 'bytes',
    'Content-Length': body.length,
    ...(range ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}),
  });
  res.end(body);
}

// 3. The demo add-on, in whichever language is being shot.
const state = { lang: 'en', covers: new Map(), screens: new Map(), fresh: 0 };

function addon(path) {
  const lib = demoLibrary(state.lang, STORE);
  const withAudio = [lib.laksa, lib.boat, lib.lamp].filter(Boolean);
  const all = [...withAudio, ...lib.rows.flatMap((row) => row.books)];
  const preview = (b) => ({
    id: b.id,
    type: 'audiobook',
    name: b.name,
    author: b.author,
    cover: `${ORIGIN}/demo/covers/${state.lang}/${b.cover}.png`,
    durationMs: b.durationMs,
  });
  if (path === 'manifest.json') {
    return {
      id: 'app.lelap.demo',
      version: '1.0.0',
      protocol: 1,
      protocolVersion: 2,
      name: 'Demo',
      description: 'Made-up books with drawn covers and silent audio, for screenshots.',
      types: ['audiobook'],
      resources: ['catalog', 'meta', 'stream'],
      idPrefixes: ['demo:'],
      catalogs: lib.rows.map((row) => ({ type: 'audiobook', id: row.id, name: row.name })),
    };
  }
  let m = /^catalog\/audiobook\/([\w-]+)(?:\/[^/]*)?\.json$/.exec(path);
  if (m) {
    const row = lib.rows.find((r) => r.id === m[1]);
    return { metas: row ? row.books.map(preview) : [] };
  }
  m = /^meta\/audiobook\/(.+)\.json$/.exec(path);
  if (m) {
    const book = all.find((b) => b.id === decodeURIComponent(m[1]));
    if (!book) return null;
    let at = 0;
    const chapters = book.chapters.map((c) => {
      const chapter = { title: c.title, startMs: at };
      at += c.durationMs;
      return chapter;
    });
    return {
      meta: { ...preview(book), description: book.description, language: state.lang, chapters },
    };
  }
  m = /^stream\/audiobook\/(.+)\.json$/.exec(path);
  if (m) {
    const book = all.find((b) => b.id === decodeURIComponent(m[1]));
    if (!book) return null;
    // The shelves are real titles, so they stay metadata only, as a reading list's would: only
    // the made-up books have audio.
    if (!withAudio.includes(book)) return { streams: [] };
    return {
      streams: [
        {
          sourceKey: `${book.id}:silent`,
          name: 'Demo',
          title: STORE ? 'Sample audio' : 'Silent audio',
          mime: 'audio/wav',
          downloadable: false,
          parts: book.chapters.map((c) => ({
            title: c.title,
            url: `${ORIGIN}/demo/audio/${c.durationMs}.wav`,
            durationMs: c.durationMs,
          })),
        },
      ],
    };
  }
  return null;
}

// A made-up podcast's feed, one episode a week. Its fresh episodes are there only once the
// listener has subscribed and the app asks again, which is what makes them new.
function feed(id) {
  const show = PODCASTS.find((p) => p.id === id);
  if (!show) return null;
  const item = (n, at) => `<item><title>Episode ${n}</title><guid>${id}-${n}</guid>
<pubDate>${new Date(at).toUTCString()}</pubDate><itunes:duration>1800</itunes:duration>
<enclosure url="${ORIGIN}/demo/audio/1800000.wav" type="audio/wav" length="0"/></item>`;
  const now = storeNow();
  const old = Array.from({ length: show.episodes }, (_, i) =>
    item(show.episodes - i, now - (i + 1) * 7 * 86_400_000),
  );
  const fresh = Array.from({ length: state.fresh ? show.fresh : 0 }, (_, i) =>
    // A second apart, so the shows always come in the same order.
    item(show.episodes + i + 1, state.fresh + (PODCASTS.length - PODCASTS.indexOf(show)) * 1000),
  );
  return `<?xml version="1.0"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
<channel><title>${show.title}</title><itunes:author>${show.author}</itunes:author>
<itunes:image href="${ORIGIN}/demo/covers/en/${id}.png"/>${fresh.join('')}${old.join('')}</channel></rss>`;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

async function serve(req, res) {
  const url = new URL(req.url, ORIGIN);
  const path = decodeURIComponent(url.pathname);
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (path.startsWith('/demo/audio/')) return sendSilence(req, res, Number(path.slice(12, -4)));
  // The web app sends plain-http covers through its proxy; this stands in for it, for our own only.
  // The player's cover arrives proxied twice, so unwrap until a plain path is left.
  let target = url;
  while (target.pathname === '/proxy/cover') {
    target = new URL(target.searchParams.get('url') ?? '/', ORIGIN);
  }
  const cover = decodeURIComponent(target.pathname);
  if (cover.startsWith('/demo/covers/')) {
    const png = state.covers.get(cover.slice(13, -4));
    if (!png) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'image/png' });
    return res.end(png);
  }
  if (path === '/proxy/feed') {
    const xml = feed(/\/feeds\/(\w+)\.xml$/.exec(url.searchParams.get('url') ?? '')?.[1]);
    res.writeHead(xml ? 200 : 404, { 'Content-Type': 'application/rss+xml' });
    return res.end(xml ?? undefined);
  }
  if (path.startsWith('/store-screen/')) {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    return res.end(state.screens.get(path.slice(14, -4)));
  }
  if (path.startsWith('/store-picture/')) {
    const picture = PICTURES.find((p) => p.screen === path.slice(15));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(picturePage(picture, ACCENTS, THEMES.day.colors));
  }
  if (path === '/store-icon.png') {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    return res.end(await readFile(join(LISTING, 'icon.png')));
  }
  if (path.startsWith('/demo/')) {
    const body = addon(path.slice(6));
    if (!body) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(body));
  }
  if (path.startsWith('/cover-src/')) {
    const [lang, key] = path.slice(11).split('/');
    const source = coverSource(key, lang);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(
      source.html ??
        `<!doctype html><style>html,body{margin:0}svg{display:block}</style>${source.svg}`,
    );
  }
  if (path === '/feature-src') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(await featureGraphic());
  }
  if (path.startsWith('/fonts/') && FONTS[path.slice(7)]) {
    res.writeHead(200, { 'Content-Type': 'font/woff2' });
    return res.end(await readFile(join(SITE, 'node_modules', FONTS[path.slice(7)])));
  }
  if (path.startsWith('/off/')) return res.writeHead(404).end();
  // The exported app; any other path is a route of the single-page app.
  let file = join(WEB, normalize(path));
  if (relative(WEB, file).startsWith('..') || !(await stat(file).catch(() => null))?.isFile()) {
    file = join(WEB, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(await readFile(file));
}

// 4. Covers: drawn by the browser, so the hero cover gets the site's own fonts.
async function renderCovers(browser, lang) {
  const page = await browser.newPage({ width: 600, height: 600, scale: 1 });
  for (const key of COVER_KEYS) {
    await page.goto(`${ORIGIN}/cover-src/${lang}/${key}`);
    await page.eval('document.fonts.ready.then(() => true)');
    const png = await page.screenshot({ x: 0, y: 0, width: 600, height: 600 });
    state.covers.set(`${lang}/${key}`, png);
  }
  await page.dispose();
}

// The store's 1024 × 500 banner: the app icon, the name and the short description, next to the
// demo book's cover. Few words, as Play crops and overlays it in places.
async function featureGraphic() {
  const short = (await readFile(join(LISTING, '../short_description.txt'), 'utf8')).trim();
  return `<!doctype html><html><head><style>
@font-face{font-family:'Space Grotesk';src:url(/fonts/space-grotesk.woff2)}
@font-face{font-family:Inter;src:url(/fonts/inter.woff2)}
html,body{margin:0;width:1024px;height:500px;overflow:hidden;background:#0d0e11;color:#ede6d6}
body{display:flex;align-items:center;gap:56px;padding:0 72px;box-sizing:border-box;
  background:radial-gradient(circle at 78% 50%,rgba(245,176,65,.16),transparent 55%),#0d0e11}
.text{flex:1}
.name{display:flex;align-items:center;gap:20px;font:700 72px/1 'Space Grotesk';letter-spacing:-.02em}
.name img{width:88px;height:88px;border-radius:22px}
p{font:400 26px/1.4 Inter;color:#b9b2a3;margin:28px 0 0;max-width:540px}
.cover{width:300px;height:300px;border-radius:14px;transform:rotate(3deg);
  box-shadow:0 24px 60px rgba(0,0,0,.55)}
</style></head><body>
<div class="text"><div class="name"><img src="/store-icon.png" alt="">Lelap</div><p>${short}</p></div>
<img class="cover" src="/demo/covers/en/laksa.png" alt="">
</body></html>`;
}

// One of this script's own pages as a PNG, once its fonts and pictures are there.
async function render(browser, path, { width, height }) {
  const page = await browser.newPage({ width, height, scale: 1 });
  await page.goto(`${ORIGIN}${path}`);
  await page.eval('document.fonts.ready.then(() => true)');
  await page.waitFor(
    () => [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    path,
  );
  const png = await page.screenshot({ x: 0, y: 0, width, height });
  await page.dispose();
  return png;
}

// Steps both sets of shots share, on one page of the app.
function driver(page, ui) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  return {
    pause,
    async settle(still) {
      await page.waitFor(
        () => [...document.images].every((img) => img.complete && img.naturalWidth > 0),
        'the covers',
      );
      // Source badges arrive one by one as the app asks the add-on; wait until the screen is still.
      // Not on the player, whose clocks never stop.
      if (still) await page.waitStill(() => document.body.innerText);
      await pause(800); // covers fade in
    },
    // To a place in the whole book. The default is chapter 3 of the hero book at 12:04:
    // 18:12 + 23:40 + 12:04.
    async jump(to = '53:56') {
      await page.find(ui('Add bookmark')); // the player is open; a book's page lists lengths too
      await page.click(/^\d+:\d\d$/); // the elapsed time opens Jump to
      await page.click(ui('Time to jump to'));
      await page.type(to);
      await page.click(ui('Go'));
    },
  };
}

// 5. The app, driven like a person would: through its own buttons, found by their labels in the
// language being shot (the app's catalog), so the flow fails loudly when the UI changes.
async function shootLanguage(browser, lang) {
  state.lang = lang;
  await renderCovers(browser, lang);
  const catalog =
    lang === 'en'
      ? {}
      : JSON.parse(await readFile(join(APP, `src/i18n/catalogs/${lang}.json`), 'utf8'));
  const ui = (text, vars = {}) => {
    const line = lang === 'en' ? text : catalog[text];
    if (!line) throw new Error(`The app has no ${lang} line for “${text}”.`);
    return line.replace(/\{(\w+)\}/g, (_, key) => String(vars[key]));
  };
  const lib = demoLibrary(lang);
  const page = await browser.newPage(PHONE);
  state.page = page;
  const { pause, settle, jump } = driver(page, ui);
  const debug = async (name) => {
    if (args.debug)
      await writeFile(join(WORK, `debug-${lang}-${name}.png`), await page.screenshot());
  };

  await page.goto(`${ORIGIN}/`);
  // An empty device starts with the welcome (M82); skip it to reach Home.
  const opened = await page.find(new RegExp(`^(Skip|${lib.rows[1].name})$`), 40_000);
  if (opened && (await page.has('Skip'))) await page.click('Skip');
  await page.find(lib.rows[1].name, 40_000);
  if (lang !== 'en') {
    await page.goto(`${ORIGIN}/settings/look`);
    await page.click(catalog['@language']);
    await page.find(ui('Language'));
    await pause(2500); // the web app saves its database a moment after a change
  }

  // Start the hero book, so Home has something to continue.
  await page.goto(`${ORIGIN}/item?type=audiobook&id=${encodeURIComponent(lib.laksa.id)}`);
  await page.click(ui('Play'));
  await jump();
  await pause(2500); // the position is saved every few seconds
  await debug('first-play');

  // Home after a fresh start: the book to continue, then the add-on's rows.
  await page.goto(`${ORIGIN}/`);
  await page.find(ui('Continue listening'), 40_000);
  await page.find(lib.rows[1].name);
  await settle(true);
  const shots = { home: await page.screenshot() };

  // The player, picked up from Home, a little faster and with a sleep timer running.
  await page.click(ui('Continue listening'));
  // At 1× the speed sits under More, which lists it by its spoken label.
  await page.click(ui('More'));
  await page.click(ui('Speed, {speed}×', { speed: 1 }));
  await page.click('1.25×');
  if (await page.has(ui('Close'))) await page.click(ui('Close'));
  await page.click(ui('Sleep timer'));
  await page.click(ui('{n} minutes', { n: 30 }));
  if (await page.has(ui('Close'))) await page.click(ui('Close'));
  await jump();
  await settle();
  shots.player = await page.screenshot();
  if (page.errors.length) log('page errors:', page.errors.join('\n'));
  state.page = null;
  await page.dispose();
  return shots;
}

// 6. The store's screens: an evening with the demo library, in the app's English. The page's clock
// starts at half past ten, so the times on the screens belong to the captions over them.
const EVENING = new Date(new Date().setHours(22, 31, 0, 0)).getTime();
const STARTED = Date.now();
const storeNow = () => EVENING + Date.now() - STARTED;

// Runs in the page before the app: moves its clock.
const eveningClock = (shift) => {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...parts) {
      if (parts.length > 0) super(...parts);
      else super(Real.now() + shift);
    }
    static now() {
      return Real.now() + shift;
    }
  };
};

// Runs in the page before the app: the web app has no local folders, so this gives it the phone's
// side of `platform/library`, reading a made-up folder. The app does the rest itself, as on a phone:
// it lists the folder, reads the tags and fills the Library. The module is known by a line in it, as
// the bundle has no names; `phoneFolderFound` says it was there.
const phoneFolder = (books) => {
  const tagsOf = async (uri) => {
    const { name, author, durationMs, chapters, cover } = books.find((b) => b.uri === uri);
    const image = await (await fetch(cover)).blob();
    const root = await navigator.storage.getDirectory();
    const covers = await root.getDirectoryHandle('covers', { create: true });
    const file = `${name}.png`;
    const out = await (await covers.getFileHandle(file, { create: true })).createWritable();
    await out.write(image);
    await out.close();
    return {
      durationMs,
      title: name,
      album: name,
      artist: author,
      albumArtist: author,
      coverPath: `/covers/${file}`,
      chapters,
    };
  };
  const phone = {
    LOCAL_FOLDERS: true,
    pickFolder: async () => ({
      uri: 'content://audiobooks',
      name: 'Audiobooks',
      location: 'primary:Audiobooks',
    }),
    hasPermission: async () => true,
    listTree: async () => books.map((b) => b.file),
    readTags: tagsOf,
  };
  let define;
  Object.defineProperty(globalThis, '__d', {
    configurable: true,
    get: () => define,
    set: (metro) => {
      define = (factory, ...rest) => {
        if (!String(factory).includes('Local folders are only on Android.')) {
          return metro(factory, ...rest);
        }
        globalThis.phoneFolderFound = true;
        return metro(
          (g, r, i, a, m, e, d) => {
            const web = {};
            factory(g, r, i, a, { exports: web }, web, d);
            Object.assign(e, web, phone);
          },
          ...rest,
        );
      };
    },
  });
};

// The hero of these pictures is A Slow Boat to Morning, whose title fits on one line of the player.
// Chapter 3 at 12:04, after two chapters of 24 minutes.
const HERE = '1:00:04';

// The Library of someone whose books are in a folder on the phone, some of them under way.
async function shootPhone(page) {
  const books = phoneBooks().map(({ cover, chapters, ...book }) => {
    const fileName = `${book.name}.m4b`;
    const uri = `${ORIGIN}/demo/audio/${book.durationMs}.wav?${encodeURIComponent(book.name)}`;
    return {
      ...book,
      uri,
      cover: `${ORIGIN}/demo/covers/en/${cover}.png`,
      chapters: chapters.map((c, i) => ({ title: c.title, startMs: i * c.durationMs })),
      file: {
        location: `primary:Audiobooks/${fileName}`,
        relPath: fileName,
        name: fileName,
        size: book.durationMs * 8,
        modifiedAt: EVENING,
        uri,
      },
    };
  });
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(${eveningClock})(${EVENING - STARTED});(${phoneFolder})(${JSON.stringify(books)})`,
  });
  const { pause, settle, jump } = driver(page, (text) => text);
  await page.goto(`${ORIGIN}/`);
  await page.find('Skip', 40_000);
  if (!(await page.eval('globalThis.phoneFolderFound'))) {
    throw new Error('The app has no “Local folders are only on Android.” module any more.');
  }
  await page.click('Skip');
  await pause(2500);
  await page.goto(`${ORIGIN}/library`);
  await page.click('Choose your audiobooks folder');
  for (const { name, at } of books.filter((b) => b.at)) {
    await page.click(name); // a book in the Library plays at once
    await jump(at);
    await pause(2500); // the position is saved every few seconds
    await page.goto(`${ORIGIN}/library`);
  }
  await page.find(books[0].name, 40_000);
  // A mouse gets a button for each row's menu; a phone has the long press instead.
  await page.eval(`document.querySelectorAll('[aria-label^="More for "]').forEach((el) => {
    el.style.display = 'none';
  })`);
  await settle(true);
  const png = await page.screenshot();
  if (args.debug) await writeFile(join(WORK, 'debug-phone.png'), png);
  if (page.errors.length) log('page errors:', page.errors.join('\n'));
  await page.dispose();
  return png;
}

async function shootStore(browser) {
  state.lang = 'en';
  await renderCovers(browser, 'en');
  // Two phones at once: each page has its own storage.
  const page = await browser.newPage(SCREEN);
  const folder = shootPhone(page).catch((error) => {
    state.page = page; // the screen to save is this one's
    throw error;
  });
  const [phone, shots] = await Promise.all([folder, shootEvening(browser)]);
  return { ...shots, phone };
}

// One evening with the demo library: every screen but the phone's folder.
async function shootEvening(browser) {
  const lib = demoLibrary('en', true);
  const page = await browser.newPage(SCREEN);
  state.page = page;
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(${eveningClock})(${EVENING - STARTED})`,
  });
  const { pause, settle, jump } = driver(page, (text) => text);
  const shots = {};
  const shoot = async (name, still) => {
    await settle(still);
    shots[name] = await page.screenshot();
    if (args.debug) await writeFile(join(WORK, `debug-${name}.png`), shots[name]);
  };
  const play = async (book) => {
    await page.goto(`${ORIGIN}/item?type=audiobook&id=${encodeURIComponent(book.id)}`);
    await page.find('Play', 40_000);
    await page.click('Play');
  };
  // A sheet that is still sliding away takes the next click.
  const sheetGone = () =>
    page.waitFor(() => !document.querySelector('[aria-modal="true"]'), 'the sheet to close');
  const jumpTo = async (at) => {
    await jump(at);
    await sheetGone();
  };
  const bookmark = async (at, note) => {
    await jumpTo(at);
    await page.click('Add bookmark');
    await page.find('Bookmark saved');
    await page.type(note);
    await page.click('Done');
    await sheetGone();
  };
  const timer = async (choice) => {
    await page.click(/^Sleep timer/);
    await page.click(choice);
    await sheetGone();
  };

  await page.goto(`${ORIGIN}/`);
  await page.find('Skip', 40_000);
  await page.click('Skip');
  await page.find(lib.rows[1].name, 40_000);
  await pause(2500); // the web app saves its database a moment after a change

  await page.goto(`${ORIGIN}/podcasts`);
  for (const { id } of PODCASTS) {
    await page.click('Add podcasts');
    await page.click('Paste a podcast’s feed address');
    await page.type(`${ORIGIN}/feeds/${id}.xml`);
    await page.click('Add');
    await page.find('Podcast settings', 40_000);
    await page.click('Back');
  }
  await pause(2500);
  state.fresh = storeNow();

  await play(lib.lamp);
  await bookmark('22:10', 'The song they sing on the quay');
  await bookmark('1:04:45', 'So who sent the letter?');
  await bookmark('2:10:20', 'Ask Sam if this harbour is real');
  await pause(2500);
  await play(lib.boat);
  await bookmark('14:20', 'Read this one aloud to Dad');
  await bookmark('39:05', 'The best goodbye in any book');
  await bookmark('56:40', 'For the card to Ida');
  await jumpTo(HERE);
  await pause(2500); // the position is saved every few seconds

  await page.goto(`${ORIGIN}/podcasts`);
  await page.find(/new/, 40_000);
  await shoot('podcasts', true);

  await page.goto(`${ORIGIN}/bookmarks`);
  await page.find('Read this one aloud to Dad');
  await shoot('bookmarks', true);

  await page.goto(`${ORIGIN}/`);
  await page.find('Continue listening', 40_000);
  await page.find(lib.rows[1].name);
  await shoot('home', true);

  // The player with a sleep timer running, then the timer's own sheet.
  await page.click('Continue listening');
  await timer('30 minutes');
  await jumpTo(HERE);
  await shoot('player');
  await timer('End of chapter');
  await jumpTo(HERE);
  await page.click(/^Sleep timer/);
  await shoot('sleep');

  await page.goto(`${ORIGIN}/server`);
  await page.click('Jellyfin');
  for (const [label, text] of [
    ['Server address', 'https://books.example.org'],
    ['Username', 'mira'], // the add-on card lies over what is below
  ]) {
    // The label's own text comes first on the page, so the field is found by what it is.
    await page.eval(`document.querySelector('input[aria-label="${label}"]').focus()`);
    await page.type(text);
  }
  // Only a browser shows this line; the phone the picture is for never does.
  await page.eval(`(() => {
    document.activeElement.blur();
    const note = [...document.querySelectorAll('div')].find(
      (el) => el.children.length === 0 && el.textContent.startsWith('In the browser'),
    );
    note.style.display = 'none';
  })()`);
  await shoot('servers', true);

  await page.goto(`${ORIGIN}/settings/look`);
  await page.click('Sepia');
  await pause(2500);
  await shoot('light', true);

  if (page.errors.length) log('page errors:', page.errors.join('\n'));
  state.page = null;
  await page.dispose();
  return shots;
}

// 7. PNG at the phone's full size, to compare with the site's mock-ups.
async function save(lang, shots) {
  await mkdir(OUT, { recursive: true });
  for (const [screen, png] of Object.entries(shots)) {
    const file = join(OUT, `${screen}-${lang}.png`);
    await writeFile(file, png);
    log('wrote', file, `${((await stat(file)).size / 1024).toFixed(0)} kB`);
  }
}

// For the store: each screen under its caption, numbered in the order the listing shows them.
async function saveStore(browser, shots) {
  for (const [name, png] of Object.entries(shots)) state.screens.set(name, png);
  const dir = join(OUT, 'phoneScreenshots');
  await mkdir(dir, { recursive: true });
  // F-Droid shows every file in the folder, so one from an earlier set must not stay behind.
  for (const old of await readdir(dir)) {
    if (/^\d+_[\w-]+\.png$/.test(old)) await rm(join(dir, old));
  }
  for (const [i, { screen }] of PICTURES.entries()) {
    const file = join(dir, `${i + 1}_${screen}.png`);
    await writeFile(file, await render(browser, `/store-picture/${screen}`, PICTURE));
    log('wrote', file, `${((await stat(file)).size / 1024).toFixed(0)} kB`);
  }
  const banner = join(OUT, 'featureGraphic.png');
  await writeFile(banner, await render(browser, '/feature-src', { width: 1024, height: 500 }));
  log('wrote', banner);
}

async function main() {
  exportApp();
  const server = createServer((req, res) =>
    serve(req, res).catch((error) => {
      console.error(error);
      res.writeHead(500).end();
    }),
  );
  await new Promise((r) => server.listen(PORT, 'localhost', r));
  const browser = await launchChrome();
  try {
    // The listing is English for now; the shelves' classics have English titles.
    if (STORE) await saveStore(browser, await shootStore(browser));
    else {
      for (const lang of args.lang ?? LANGUAGES) {
        log('shooting', lang);
        await save(lang, await shootLanguage(browser, lang));
      }
    }
  } catch (error) {
    // A broken page must not hide the error that broke it.
    const png = await state.page?.screenshot().catch(() => null);
    if (png) {
      await writeFile(join(WORK, 'failed.png'), png);
      log(`failed; the last screen is in ${join(WORK, 'failed.png')}`);
    }
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
}

await main();
