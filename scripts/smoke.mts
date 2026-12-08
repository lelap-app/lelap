// `node scripts/smoke.mts [part] [base-url]`: is what a deploy just put live really up? Read-only,
// never signs in. Each deploy job runs it last for its own part; a self-hoster passes their own
// base URL. Without a base, the address comes from the same variables the deploy jobs use:
//   site     https://$LELAP_DOMAIN     the landing page, /privacy/, robots.txt and one built asset
//   web      $WEB_ORIGIN               the web app shell, and the script it points at loads
//   catalog  https://$CATALOG_DOMAIN   /health answers {"status":"ok"}
//   proxy    https://$PROXY_DOMAIN     the same
//   sync     https://$SYNC_DOMAIN      the same
//   updates  https://$UPDATES_DOMAIN   the same
//   status   https://$STATUS_DOMAIN    /health, and / is the status page
// Without a part, every part whose address is set. Retries for a minute (SMOKE_SECONDS), as a new
// version takes a few seconds to reach every location. Exit 0 when all pass, 1 otherwise.

export type Fetch = (url: URL, init: RequestInit) => Promise<Response>;
type Check = { path: string; ok: (res: Response, body: string) => string | null };

const html = (needle: string) => (res: Response, body: string) =>
  res.status !== 200 ? `status ${res.status}` : body.includes(needle) ? null : `no "${needle}"`;
const healthy = (res: Response, body: string) => {
  if (res.status !== 200) return `status ${res.status}`;
  try {
    return (JSON.parse(body) as { status?: unknown }).status === 'ok' ? null : `answered ${body}`;
  } catch {
    return 'not JSON';
  }
};
const health: Check[] = [{ path: '/health', ok: healthy }];

export const PARTS: Record<string, Check[]> = {
  site: [
    { path: '/', ok: html('Lelap') },
    { path: '/privacy/', ok: html('Lelap') },
    { path: '/robots.txt', ok: html('User-agent') },
  ],
  web: [{ path: '/', ok: html('<script') }],
  catalog: health,
  proxy: health,
  sync: health,
  updates: health,
  status: [...health, { path: '/', ok: html('Lelap') }],
};

/** The first built script or stylesheet a page points at, as a same-origin path. */
const ASSET = /<(?:script|link)[^>]*\s(?:src|href)="(\/[^"]+\.(?:js|css))"/;

/** Every check of a part against base, once; the failures, empty when all pass. */
export async function smoke(part: string, base: URL, get: Fetch = fetch): Promise<string[]> {
  const checks = PARTS[part];
  if (!checks) return [`no part "${part}"; one of ${Object.keys(PARTS).join(', ')}`];
  const failures: string[] = [];
  for (const c of checks) {
    try {
      const res = await get(new URL(c.path, base), { redirect: 'manual' });
      const body = await res.text();
      const why = c.ok(res, body);
      if (why) failures.push(`${part} ${c.path}: ${why}`);
      // A page must point at assets that exist, or a half-uploaded build shows a blank page.
      if ((part === 'site' || part === 'web') && c.path === '/' && !why) {
        const asset = ASSET.exec(body)?.[1];
        const res2 = asset ? await get(new URL(asset, base), {}) : null;
        if (res2?.status !== 200)
          failures.push(`${part} ${asset ?? '(no asset)'}: ${res2?.status ?? 'missing'}`);
      }
    } catch (e) {
      failures.push(`${part} ${c.path}: ${(e as Error).message}`);
    }
  }
  return failures;
}

const https = (host: string | undefined) => (host ? `https://${host}` : undefined);
const BASES: Record<string, string | undefined> = {
  site: https(process.env.LELAP_DOMAIN),
  web: process.env.WEB_ORIGIN || undefined,
  catalog: https(process.env.CATALOG_DOMAIN),
  proxy: https(process.env.PROXY_DOMAIN),
  sync: https(process.env.SYNC_DOMAIN),
  updates: https(process.env.UPDATES_DOMAIN),
  status: https(process.env.STATUS_DOMAIN),
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const [part, arg] = process.argv.slice(2);
  if (part && !PARTS[part]) {
    console.error(`smoke: no part "${part}"; one of ${Object.keys(PARTS).join(', ')}`);
    process.exit(1);
  }
  const targets = (part ? [part] : Object.keys(PARTS))
    .map((p) => [p, part ? (arg ?? BASES[p]) : BASES[p]] as const)
    .filter((t): t is readonly [string, string] => !!t[1])
    .map(([p, raw]) => [p, new URL(raw)] as const);
  if (targets.length === 0) {
    console.log(`smoke${part ? ` ${part}` : ''}: no address set, nothing to check.`);
    process.exit(0);
  }
  const deadline = Date.now() + Number(process.env.SMOKE_SECONDS ?? 60) * 1000;
  const round = async () => (await Promise.all(targets.map(([p, b]) => smoke(p, b)))).flat();
  let failures = await round();
  while (failures.length > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 5000));
    failures = await round();
  }
  for (const [p, b] of targets)
    if (!failures.some((f) => f.startsWith(`${p} `)))
      console.log(
        `✓ ${p} at ${b.origin}: ${PARTS[p]?.length === 1 ? 'its check passes' : `all ${PARTS[p]?.length} checks pass`}`,
      );
  if (failures.length > 0) {
    console.error(`✗ ${failures.length} failed:\n- ${failures.join('\n- ')}`);
    process.exit(1);
  }
}
