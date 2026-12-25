// The update check sends no install ID and no error text: expo-updates adds both, and the app
// config replaces them with nothing. The native code refuses a run-time header the config doesn't
// name, and then keeps the build's channel, so both places must name the same ones.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const problems = [];

const { requestHeaders } = require('../app.config.js')({ config: {} }).updates;
for (const name of ['EAS-Client-ID', 'Expo-Fatal-Error']) {
  if (requestHeaders[name] !== '') problems.push(`app.config.js: ${name} is not sent empty.`);
}
if (requestHeaders['expo-channel-name'] !== 'production')
  problems.push('app.config.js: the channel is not production.');

const ota = readFileSync(path('../src/ota.ts'), 'utf8');
if (!/setUpdateRequestHeadersOverride\(\{\s*\.\.\.updateHeaders,\s*'expo-channel-name':/.test(ota))
  problems.push('src/ota.ts: the beta switch leaves out the headers in updateHeaders.json.');

// They only win while expo-updates sets the configured headers after its own, for both requests.
const downloader = readFileSync(
  path(
    '../node_modules/expo-updates/android/src/main/java/expo/modules/updates/loader/FileDownloader.kt',
  ),
  'utf8',
);
for (const request of ['createRequestForAsset', 'createRequestForRemoteUpdate']) {
  const from = downloader.indexOf(`fun ${request}(`);
  const body = downloader.slice(from, downloader.indexOf('.build()', from));
  const own = Math.max(body.lastIndexOf('EAS-Client-ID'), body.lastIndexOf('Expo-Fatal-Error'));
  const configured = body.indexOf('in configuration.requestHeaders');
  if (from < 0 || own < 0 || configured < own)
    problems.push(`expo-updates: ${request} no longer sets the configured headers last.`);
}

if (problems.length > 0) {
  for (const p of problems) console.error(p);
  process.exit(1);
}
console.log('Update check: no install ID and no error text in its headers.');
