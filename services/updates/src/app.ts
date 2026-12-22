// The updates service's routes: Expo Updates manifests from the downloads bucket.
import { Hono } from 'hono';

import { patchKey } from './history';
import { CONTENT_TYPES } from './manifest';
import { CHANNELS, manifestId, parsePublished, publishedKey, SAFE_NAME } from './published';

/** Read-only access to the downloads bucket (R2 on Workers, a folder on Node). */
export type Storage = {
  text: (key: string) => Promise<string | null>;
  file: (key: string) => Promise<ReadableStream | Uint8Array<ArrayBuffer> | null>;
};

const PROTOCOL_HEADERS = {
  'expo-protocol-version': '1',
  'expo-sfv-version': '0',
  // Every device asks with its own headers; nothing in between may answer for another.
  'cache-control': 'private, max-age=0',
} as const;

function part(name: string, body: string, headers: Record<string, string> = {}): string {
  const lines = [
    `content-disposition: inline; name="${name}"`,
    'content-type: application/json; charset=utf-8',
    ...Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
  ];
  return `${lines.join('\r\n')}\r\n\r\n${body}\r\n`;
}

/**
 * The patch a phone may take instead of the bundle at `ota/<runtime>/<id>/…` (M70): only when it
 * asks for bsdiff and names the update it runs. Null means the whole bundle.
 */
function wantedPatch(
  segments: string[],
  header: (name: string) => string | undefined,
): { key: string; baseId: string } | null {
  const [, runtimeVersion = '', id = ''] = segments;
  const formats = (header('a-im') ?? '').split(',').map((f) => f.split(';')[0]?.trim());
  if (!formats.some((f) => f?.toLowerCase() === 'bsdiff')) return null;
  const requested = header('expo-requested-update-id');
  if (requested && requested.toLowerCase() !== id.toLowerCase()) return null;
  const baseId = (header('expo-current-update-id') ?? '').toLowerCase();
  const key = patchKey(runtimeVersion, id, baseId);
  return key ? { key, baseId } : null;
}

export function createApp(storage: Storage): Hono {
  const app = new Hono();

  app.get('/', (c) => c.json({ service: 'lelap-updates', protocol: 1 }));
  // For the status page (M142): answers without reading the bucket.
  app.get('/health', (c) => c.json({ status: 'ok' }, 200, { 'Cache-Control': 'no-store' }));

  // The Expo Updates protocol, version 1: https://docs.expo.dev/technical-specs/expo-updates-1/
  app.get('/manifest', async (c) => {
    const platform = c.req.header('expo-platform') ?? c.req.query('platform');
    const runtimeVersion = c.req.header('expo-runtime-version') ?? c.req.query('runtime-version');
    const channel = c.req.header('expo-channel-name') ?? 'production';
    const protocol = Number(c.req.header('expo-protocol-version') ?? '0');

    if (protocol !== 1) return c.json({ error: 'Only protocol version 1 is served.' }, 406);
    if (platform !== 'android') return c.json({ error: 'Only Android has updates.' }, 400);
    if (!runtimeVersion || !SAFE_NAME.test(runtimeVersion)) {
      return c.json({ error: 'Missing or invalid expo-runtime-version.' }, 400);
    }
    if (!(CHANNELS as readonly string[]).includes(channel)) {
      return c.json({ error: 'Unknown channel.' }, 400);
    }

    const text = await storage.text(publishedKey(channel, runtimeVersion));
    const published = text === null ? null : parsePublished(text);
    // 204 tells protocol 1 clients there is nothing to load; no signature needed for that.
    if (!published) return c.body(null, 204, PROTOCOL_HEADERS);
    const current = c.req.header('expo-current-update-id');
    if (current && current.toLowerCase() === manifestId(published.manifest)?.toLowerCase()) {
      return c.body(null, 204, PROTOCOL_HEADERS);
    }

    const signature = `sig="${published.signature}", keyid="${published.keyId}", alg="rsa-v1_5-sha256"`;
    const boundary = `lelap-${crypto.randomUUID()}`;
    const body =
      `--${boundary}\r\n` +
      part('manifest', published.manifest, { 'expo-signature': signature }) +
      `--${boundary}\r\n` +
      part('extensions', JSON.stringify({ assetRequestHeaders: {} })) +
      `--${boundary}--\r\n`;
    return c.body(body, 200, {
      ...PROTOCOL_HEADERS,
      'content-type': `multipart/mixed; boundary=${boundary}`,
    });
  });

  // Bundles and assets, by the paths the manifests name. Never audio: only the types above.
  app.get('/ota/*', async (c) => {
    let key: string;
    try {
      key = decodeURIComponent(new URL(c.req.url).pathname.slice(1));
    } catch {
      // A malformed escape names no file.
      return c.json({ error: 'Not found.' }, 404);
    }
    const segments = key.split('/');
    if (segments.some((s) => s === '' || s === '.' || s === '..' || !SAFE_NAME.test(s))) {
      return c.json({ error: 'Not found.' }, 404);
    }
    const extension = key.split('.').pop()?.toLowerCase() ?? '';
    const type = CONTENT_TYPES[extension];
    if (!type || segments[1] === 'channels') return c.json({ error: 'Not found.' }, 404);
    const isBundle = extension === 'bundle';
    const wanted = isBundle ? wantedPatch(segments, (name) => c.req.header(name)) : null;
    const patch = wanted && (await storage.file(wanted.key));
    if (patch) {
      // RFC 3229, as expo-updates reads it. The app checks the patched bundle against the hash in
      // the signed manifest and asks again for the whole bundle when it doesn't match.
      return c.body(patch, 226, {
        im: 'bsdiff',
        'expo-base-update-id': wanted.baseId,
        'content-type': 'application/octet-stream',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      });
    }
    const file = await storage.file(key);
    if (!file) return c.json({ error: 'Not found.' }, 404);
    return c.body(file, 200, {
      'content-type': type,
      // A published update never changes: each one has its own folder.
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      ...(isBundle ? { vary: 'A-IM, Expo-Current-Update-ID' } : {}),
    });
  });

  return app;
}
