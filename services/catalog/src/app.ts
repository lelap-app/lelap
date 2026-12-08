// The catalog Worker's routes: every first-party add-on under its path.
import { CORS_HEADERS, type ExecutionContextLike } from '@lelap/sdk';
import { type Context, Hono } from 'hono';

import { BASE_PATH as BOOKWYRM, bookwyrmAddon } from './bookwyrm/addon';
import { createInstance } from './bookwyrm/instance';
import { createCatalogAddon } from './catalog/addon';
import {
  BASE_PATH as INTERNET_ARCHIVE,
  createInternetArchiveAddon,
} from './internet-archive/addon';
import { BASE_PATH as LECTURES, createLecturesAddon } from './lectures/addon';
import { COURSES } from './lectures/courses';
import { transcriptRoute } from './lectures/transcript';
import { BASE_PATH as LEPAK, createLepakAddon } from './lepak/addon';
import { BASE_PATH, createLibrivoxAddon } from './librivox/addon';
import type { PodcastIndexCredentials } from './podcastindex';
import { BASE_PATH as GPODDER, gpodderAddon } from './scrobble/gpodder';
import { BASE_PATH as HARDCOVER, hardcoverAddon, hardcoverManifest } from './scrobble/hardcover';
import { hardcoverOAuth } from './scrobble/hardcover-oauth';
import { hardcoverSignIn } from './scrobble/hardcover-signin';
import { serveScrobbleAddon } from './scrobble/mount';
import { createSealer } from './scrobble/sealed';
import { BASE_PATH as SERIES, createSeriesAddon } from './series/addon';
import { createUpstream, type Platform } from './upstream';

/** Settings read from the environment (Wrangler vars and secrets, or process.env). */
export type Env = {
  PODCASTINDEX_KEY?: string;
  PODCASTINDEX_SECRET?: string;
  /** Where the source lives; it goes into the User-Agent sent upstream. */
  SOURCE_URL?: string;
  /**
   * At least 32 random characters. Seals listeners' tokens into the Hardcover and gPodder add-on
   * URLs; without it those add-ons can't be configured. Changing it means everyone configures
   * them again.
   */
  CONFIG_SECRET?: string;
  /**
   * Web builds of the app the configure pages may hand the add-on address back to, at
   * `<origin>/addon`, separated by commas, such as `https://listen.example.org`.
   */
  APP_ORIGINS?: string;
  /**
   * Lelap's app at Hardcover (Developer Apps, a web app), for signing in instead of pasting a
   * token. Its redirect URL is `<this origin>/hardcover/oauth/callback`. Sign-in is on when both
   * are set and `CONFIG_SECRET` is; the secret is a Wrangler secret, never a var.
   */
  HARDCOVER_CLIENT_ID?: string;
  HARDCOVER_CLIENT_SECRET?: string;
  /**
   * This service's public origin, such as `https://catalog.example.org`, for the Hardcover
   * redirect URL when requests arrive under another (Docker behind a proxy). Workers leave it out.
   */
  CATALOG_ORIGIN?: string;
};

/** `CATALOG_ORIGIN` when it is an https origin. */
export function catalogOrigin(env: Env): string | undefined {
  const origin = env.CATALOG_ORIGIN?.trim().replace(/\/+$/, '');
  return origin && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin) ? origin : undefined;
}

/** The web app origins in `APP_ORIGINS`, https only. */
export function returnOrigins(env: Env): string[] {
  return (env.APP_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o));
}

export function userAgent(env: Env): string {
  return env.SOURCE_URL ? `Lelap/1 (+${env.SOURCE_URL})` : 'Lelap/1';
}

export function podcastIndexCredentials(env: Env): PodcastIndexCredentials | null {
  const key = env.PODCASTINDEX_KEY?.trim();
  const secret = env.PODCASTINDEX_SECRET?.trim();
  return key && secret ? { key, secret } : null;
}

/**
 * The add-ons on one origin: the Catalog at the root, LibriVox under `/librivox`, the Internet
 * Archive under `/internet-archive`, whole series under `/series`, Open lectures under
 * `/lectures` and Lepak under `/lepak` (with Podcast Index keys only). Platform calls are
 * injected, so a Node entry only has to pass its own `fetch` (and no cache).
 */
/** The Workers execution context, which Hono's getter throws without (Node, tests). */
function contextOf(c: Context): ExecutionContextLike | undefined {
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
}

export function createApp(platform: Platform, env: Env): Hono {
  const upstream = createUpstream(platform, userAgent(env));
  const librivox = createLibrivoxAddon(upstream);
  const internetArchive = createInternetArchiveAddon(upstream);
  const series = createSeriesAddon(upstream);
  const lectures = createLecturesAddon(COURSES, catalogOrigin(env));
  const lectureTranscript = transcriptRoute(platform, COURSES, LECTURES, userAgent(env));
  const podcastIndex = podcastIndexCredentials(env);
  const catalog = createCatalogAddon(upstream, podcastIndex);
  const lepak = podcastIndex ? createLepakAddon(upstream, podcastIndex) : null;
  const agent = userAgent(env);
  // Never log a request or its body here: it may carry a listener's settings.
  const onError = (error: unknown) =>
    console.error(error instanceof Error ? error.message : 'Scrobble add-on failed');
  const shared = {
    secret: env.CONFIG_SECRET,
    onError,
    ...(platform.now ? { now: platform.now } : {}),
    ...(returnOrigins(env).length > 0 ? { returnOrigins: returnOrigins(env) } : {}),
  };
  // Signing in to Hardcover (M92) needs the app's client, a place for grants and the sealing key.
  const oauth = hardcoverOAuth(platform.fetch, {
    clientId: env.HARDCOVER_CLIENT_ID,
    clientSecret: env.HARDCOVER_CLIENT_SECRET,
    userAgent: agent,
    ...(platform.now ? { now: platform.now } : {}),
  });
  const grants = oauth && platform.grants ? platform.grants(oauth.refresh) : null;
  const configSecret = env.CONFIG_SECRET?.trim();
  const publicOrigin = catalogOrigin(env);
  const signIn =
    oauth && grants && configSecret && configSecret.length >= 32
      ? hardcoverSignIn({
          basePath: HARDCOVER,
          addonId: hardcoverManifest.id,
          secret: configSecret,
          oauth,
          grants,
          settingsFor: (grant) => ({ grant: grant.id, key: grant.key }),
          ...(returnOrigins(env).length > 0 ? { returnOrigins: returnOrigins(env) } : {}),
          ...(publicOrigin ? { origin: publicOrigin } : {}),
          ...(platform.now ? { now: platform.now } : {}),
          onError,
        })
      : null;
  // On the SDK's configure since M102; links sealed before it (`v1.`) still open.
  const hardcoverServed = serveScrobbleAddon(
    hardcoverAddon(
      platform.fetch,
      agent,
      platform.cache,
      env.CONFIG_SECRET,
      signIn && grants ? { href: `${HARDCOVER}/oauth/start`, grants } : undefined,
    ),
    { ...shared, legacy: createSealer(env.CONFIG_SECRET, 'hardcover') },
  );
  const hardcover = async (request: Request) =>
    (await signIn?.(request)) ?? hardcoverServed(request);
  const gpodder = serveScrobbleAddon(gpodderAddon(platform.userFetch ?? platform.fetch, agent), {
    ...shared,
    legacy: createSealer(env.CONFIG_SECRET, 'gpodder'),
  });
  // BookWyrm (M130): the listener's own instance, so through the fetch that keeps off private hosts.
  const bookwyrm = serveScrobbleAddon(
    bookwyrmAddon(
      createInstance(platform.userFetch ?? platform.fetch, agent, {
        ...(platform.cache ? { cache: platform.cache } : {}),
        ...(platform.now ? { now: platform.now } : {}),
        ...(platform.wait ? { wait: platform.wait } : {}),
      }),
      upstream,
    ),
    { ...shared, legacy: null },
  );

  const app = new Hono();
  // JSON only: never let a browser treat an answer as a page on this origin.
  app.use('*', async (c, next) => {
    await next();
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    // The configure pages set their own, which also allows their form and styles.
    if (!c.res.headers.has('Content-Security-Policy'))
      c.res.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    c.res.headers.set('Referrer-Policy', 'no-referrer');
  });
  app.get('/', (c) => {
    const manifest = (path: string) => new URL(path, c.req.url).href;
    return c.json(
      {
        name: 'Lelap add-ons',
        addons: [
          manifest('/manifest.json'),
          manifest(`${BASE_PATH}/manifest.json`),
          manifest(`${INTERNET_ARCHIVE}/manifest.json`),
          manifest(`${SERIES}/manifest.json`),
          manifest(`${LECTURES}/manifest.json`),
          ...(lepak ? [manifest(`${LEPAK}/manifest.json`)] : []),
        ],
        configure: [
          manifest(`${HARDCOVER}/configure`),
          manifest(`${GPODDER}/configure`),
          manifest(`${BOOKWYRM}/configure`),
        ],
      },
      200,
      CORS_HEADERS,
    );
  });
  for (const [path, serve] of [
    [HARDCOVER, hardcover],
    [GPODDER, gpodder],
    [BOOKWYRM, bookwyrm],
  ] as const) {
    app.all(path, (c) => serve(c.req.raw));
    app.all(`${path}/*`, (c) => serve(c.req.raw));
  }
  app.all(BASE_PATH, (c) => librivox.fetch(c.req.raw, undefined, contextOf(c)));
  app.all(INTERNET_ARCHIVE, (c) => internetArchive.fetch(c.req.raw, undefined, contextOf(c)));
  app.all(`${INTERNET_ARCHIVE}/*`, (c) =>
    internetArchive.fetch(c.req.raw, undefined, contextOf(c)),
  );
  app.all(SERIES, (c) => series.fetch(c.req.raw, undefined, contextOf(c)));
  app.all(`${SERIES}/*`, (c) => series.fetch(c.req.raw, undefined, contextOf(c)));
  app.get(`${LECTURES}/transcript/*`, (c) => lectureTranscript(c.req.raw));
  app.all(LECTURES, (c) => lectures.fetch(c.req.raw, undefined, contextOf(c)));
  app.all(`${LECTURES}/*`, (c) => lectures.fetch(c.req.raw, undefined, contextOf(c)));
  if (lepak) {
    app.all(LEPAK, (c) => lepak.fetch(c.req.raw, undefined, contextOf(c)));
    app.all(`${LEPAK}/*`, (c) => lepak.fetch(c.req.raw, undefined, contextOf(c)));
  }
  app.all(`${BASE_PATH}/*`, (c) => librivox.fetch(c.req.raw, undefined, contextOf(c)));
  app.all('*', (c) => catalog.fetch(c.req.raw, undefined, contextOf(c)));
  return app;
}
