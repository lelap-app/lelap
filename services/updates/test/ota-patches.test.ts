// The release workflow's patch step (`scripts/ota-patches.mts`) against a small bucket over HTTP.
import { execFile, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import { patchKey, updateFolder } from '../src/history';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/ota-patches.mts');
const RUNTIME = 'rt1';
const NEXT = '0d4c7a52-7d1c-4a3e-9a51-0b3c2f6a9e10';
const BASE = 'cadaaee1-0605-4424-8148-21d610b73a19';
const md5 = (bytes: Buffer) => createHash('md5').update(bytes).digest('hex');
const bundleKey = (id: string, bytes: Buffer) => `${updateFolder(RUNTIME, id)}${md5(bytes)}.bundle`;
const PATCH = patchKey(RUNTIME, NEXT, BASE) ?? '';

// Two bundles that share most of their bytes but don't compress, like two releases' bytecode.
const shared = randomBytes(200_000);
const OLD = Buffer.concat([Buffer.from('old start'), shared]);
const NEW = Buffer.concat([
  shared.subarray(0, 90_000),
  Buffer.from('new'),
  shared.subarray(90_000),
]);

let dir: string;
let published: string;
let bucket: Map<string, Buffer>;
let server: Server;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'lelap-patch-test-'));
  published = join(dir, 'out');
  bucket = new Map();
  server = createServer((req, res) => {
    const bytes = bucket.get((req.url ?? '').slice(1).split('?')[0] ?? '');
    res.writeHead(bytes ? 200 : 404).end(bytes);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  write(bundleKey(NEXT, NEW), NEW);
  const record = { manifest: JSON.stringify({ id: NEXT }), signature: 'c2ln', keyId: 'main' };
  write(`ota/channels/beta/${RUNTIME}.json`, Buffer.from(JSON.stringify(record)));
  publishEarlier(OLD);
});

afterEach(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

function write(key: string, bytes: Buffer) {
  const path = join(published, key);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

function publishEarlier(bytes: Buffer) {
  const bundle = bundleKey(BASE, bytes);
  const entry = {
    runtimeVersion: RUNTIME,
    id: BASE,
    publishedAt: '2026-12-01T00:00:00.000Z',
    channels: ['beta'],
    files: [bundle],
  };
  bucket.set('ota/history.json', Buffer.from(JSON.stringify({ updates: [entry] })));
  bucket.set(bundle, bytes);
}

/** Stand-ins for the tools, as shell scripts: $1, $2 and $3 are the tools' own arguments. */
function tools(bsdiff: string, bspatch: string): string {
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  for (const [name, body] of Object.entries({ bsdiff, bspatch })) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  return `${bin}${delimiter}/usr/bin${delimiter}/bin`;
}

/** Runs the script; `path` replaces where it finds the tools. */
async function run(path?: string): Promise<{ code: number; output: string }> {
  const { port } = server.address() as AddressInfo;
  const env = { ...process.env, ...(path === undefined ? {} : { PATH: path }) };
  return new Promise((done) => {
    execFile(
      process.execPath,
      [SCRIPT, published, `http://127.0.0.1:${port}/`],
      { env },
      (error, stdout, stderr) =>
        done({ code: error ? Number(error.code ?? 1) : 0, output: stdout + stderr }),
    );
  });
}

const files = () => readdirSync(join(published, updateFolder(RUNTIME, NEXT))).sort();
const untouched = [`${md5(NEW)}.bundle`];
// The patch holds the new bundle's path, and applying it copies that file.
const GOOD = ['printf %s "$2" > "$3"', 'cp "$(cat "$3")" "$2"'] as const;

describe('ota-patches', () => {
  it('adds a patch from the earlier update, under the name the service looks for', async () => {
    const { code, output } = await run(tools(...GOOD));
    expect(output).toContain(`"from":"${BASE}"`);
    expect(code).toBe(0);
    expect(files()).toEqual([...untouched, PATCH.split('/').pop()].sort());
  });

  const failing: [string, string, string][] = [
    ['building it fails', 'exit 1', GOOD[1]],
    ['applying it fails', GOOD[0], 'exit 1'],
    ['it gives another bundle', GOOD[0], 'echo other > "$2"'],
    [
      'it is no smaller than the compressed bundle',
      'cp "$2" "$3"; cat "$2" >> "$3"',
      `head -c ${NEW.length} "$3" > "$2"`,
    ],
  ];
  it.each(failing)('leaves the patch out and succeeds when %s', async (_, bsdiff, bspatch) => {
    expect((await run(tools(bsdiff, bspatch))).code).toBe(0);
    expect(files()).toEqual(untouched);
  });

  it('leaves patches out and succeeds without the tools', async () => {
    const { code, output } = await run(join(dir, 'nothing-here'));
    expect(code).toBe(0);
    expect(output).toContain('No patch from update');
    expect(files()).toEqual(untouched);
  });

  it('never starts from a damaged, missing or unlisted bundle', async () => {
    const path = tools(...GOOD);
    bucket.set(bundleKey(BASE, OLD), Buffer.from('damaged'));
    expect((await run(path)).code).toBe(0);
    bucket.delete(bundleKey(BASE, OLD));
    expect((await run(path)).code).toBe(0);
    bucket.set('ota/history.json', Buffer.from('<html>'));
    expect((await run(path)).code).toBe(0);
    bucket.delete('ota/history.json');
    expect((await run(path)).code).toBe(0);
    expect(files()).toEqual(untouched);
  });
});

const installed = ['bsdiff', 'bspatch'].every((tool) => !spawnSync(tool).error);
// ci.yml installs both and sets this, so the real format is checked on every pull request. Other
// workflows run these tests without the tools, and must not fail for it.
const required = process.env.LELAP_TEST_BSDIFF === 'true';
describe.skipIf(!installed && !required)('with the real bsdiff', () => {
  it('gives a small BSDIFF40 patch that the service sends and bspatch turns into the bundle', async () => {
    expect((await run()).code).toBe(0);
    const patch = readFileSync(join(published, PATCH));
    // The one container expo-updates reads (its vendor/bspatch/bspatch.c).
    expect(patch.subarray(0, 8).toString('latin1')).toBe('BSDIFF40');
    expect(patch.length).toBeLessThan(NEW.length / 100);

    const read = (key: string) => {
      try {
        return new Uint8Array(readFileSync(join(published, key)));
      } catch {
        return null;
      }
    };
    const app = createApp({ text: async () => null, file: async (key) => read(key) });
    const response = await app.request(`https://updates.example.org/${bundleKey(NEXT, NEW)}`, {
      headers: { 'a-im': 'bsdiff', 'expo-current-update-id': BASE },
    });
    expect(response.status).toBe(226);
    const [from, received, result] = ['old', 'received', 'result'].map((n) => join(dir, n)) as [
      string,
      string,
      string,
    ];
    writeFileSync(from, OLD);
    writeFileSync(received, Buffer.from(await response.arrayBuffer()));
    expect(spawnSync('bspatch', [from, result, received]).status).toBe(0);
    expect(readFileSync(result).equals(NEW)).toBe(true);
  });
});
