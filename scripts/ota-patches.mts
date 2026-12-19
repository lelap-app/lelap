// Builds bsdiff patches for the over-the-air update just signed (M70), for the tag workflow, run
// with Node's type stripping after `ota.mts` and before its files are uploaded:
//   node scripts/ota-patches.mts PUBLISHED DOWNLOADS_BASE
// PUBLISHED is `ota.mts`'s output folder. For the newest earlier updates of the same native build
// and channels (`ota/history.json`) it adds PUBLISHED/ota/<runtime>/<id>/<base id>.patch, which the
// updates service sends to a phone on that update. Needs `bsdiff` and `bspatch` on the path. Every
// patch is applied and compared before it counts, and kept only when it is smaller than the
// compressed bundle. A patch that can't be built is left out: the phone then takes the whole bundle.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

import {
  HISTORY_KEY,
  parseHistory,
  patchKey,
  type PatchBase,
  pickPatchBases,
  updateFolder,
} from '../services/updates/src/history.ts';
import { manifestId, parsePublished, SAFE_NAME } from '../services/updates/src/published.ts';

const [published, downloads] = process.argv.slice(2);
if (!published || !downloads) {
  console.error('Usage: ota-patches.mts PUBLISHED DOWNLOADS_BASE');
  process.exit(1);
}
const bucket = downloads.replace(/\/$/, '');

/** Stops without a patch: phones take the whole bundle. */
function skip(reason: string): never {
  console.log(`::notice::No patches for this update: ${reason}`);
  process.exit(0);
}

const TOOL_TIMEOUT_MS = 120_000;
const run = (tool: string, ...args: string[]) =>
  execFileSync(tool, args, { stdio: ['ignore', 'ignore', 'pipe'], timeout: TOOL_TIMEOUT_MS });
const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split('\n')[0];

/** A file from the bucket; a missing one and a failed request both throw. */
async function download(key: string, query = ''): Promise<Buffer> {
  const response = await fetch(`${bucket}/${key}${query}`, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${key} answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

// The update just signed: the same one in each of its channels' records.
const channelsDir = join(published, 'ota', 'channels');
const channels = readdirSync(channelsDir);
const records = channels.flatMap((channel) =>
  readdirSync(join(channelsDir, channel)).map((name) => ({
    runtimeVersion: name.replace(/\.json$/, ''),
    id: manifestId(
      parsePublished(readFileSync(join(channelsDir, channel, name), 'utf8'))?.manifest ?? '',
    ),
  })),
);
const [update] = records;
if (!update?.id || !SAFE_NAME.test(update.runtimeVersion)) skip('its record is unreadable');
const { runtimeVersion, id } = update;
if (records.some((r) => r.id !== id || r.runtimeVersion !== runtimeVersion))
  skip('the channel records name different updates');

const folder = join(published, updateFolder(runtimeVersion, id));
const bundleName = readdirSync(folder).find((name) => name.endsWith('.bundle'));
if (!bundleName) skip('it has no bundle');
const bundlePath = join(folder, bundleName);
const bundle = readFileSync(bundlePath);

let bases: PatchBase[];
try {
  // A fresh copy past the CDN, or the newest update could be missing from the list.
  const list = parseHistory((await download(HISTORY_KEY, `?fresh=${Date.now()}`)).toString('utf8'));
  if (!list) throw new Error(`${HISTORY_KEY} is not a list of updates`);
  bases = pickPatchBases(list, { runtimeVersion, id, channels });
} catch (error) {
  skip(`${message(error)}`);
}
if (bases.length === 0) skip('no earlier update of this native build');

// What the bundle costs on the wire: the CDN compresses with about these settings.
const whole = Math.min(
  gzipSync(bundle).length,
  brotliCompressSync(bundle, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length,
);

const work = mkdtempSync(join(tmpdir(), 'lelap-patch-'));
try {
  for (const base of bases) {
    const key = patchKey(runtimeVersion, id, base.id);
    if (!key) continue;
    try {
      const old = await download(base.bundle);
      // Named by content, so a damaged or wrong copy shows here.
      if (createHash('md5').update(old).digest('hex') !== basename(base.bundle, '.bundle'))
        throw new Error('the earlier bundle is not the one its name says');
      const [from, patch, result] = ['old', 'patch', 'new'].map((n) => join(work, n)) as [
        string,
        string,
        string,
      ];
      writeFileSync(from, old);
      for (const left of [patch, result]) rmSync(left, { force: true });
      run('bsdiff', from, bundlePath, patch);
      run('bspatch', from, result, patch);
      if (!readFileSync(result).equals(bundle)) throw new Error('it does not give the new bundle');
      const { size } = statSync(patch);
      const kept = size < whole;
      // Only a finished, checked patch lands among the files to upload.
      if (kept) copyFileSync(patch, join(published, key));
      console.log(JSON.stringify({ from: base.id, patch: size, whole, kept }));
    } catch (error) {
      console.log(`::notice::No patch from update ${base.id}: ${message(error)}`);
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
