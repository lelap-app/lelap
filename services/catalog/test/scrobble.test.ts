import { readFileSync } from 'node:fs';

import type { Manifest, ScrobbleEvent } from '@lelap/sdk';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app';
import { enclosuresByGuid, playActions, serverUrl } from '../src/scrobble/gpodder';
import { firstSearchHit, latestPerItem } from '../src/scrobble/hardcover';
import { createSealer } from '../src/scrobble/sealed';
import type { FetchLike } from '../src/upstream';

const SECRET = 'test-secret-that-is-long-enough-1234567890';
// Long and with spaces, so random base64url output can never contain it by chance.
const TOKEN_VALUE = 'a plain hardcover token 7f3e';
const PASSWORD = 'gpodder password 51d8';
const FEED = readFileSync(`${import.meta.dirname}/fixtures/feed-example.xml`, 'utf8');

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string | undefined;
};

/** Answers from a handler; records every request so tests can check what left the server. */
function fake(answer: (call: Call) => Response | undefined) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call = { url, method: init.method ?? 'GET', headers: init.headers, body: init.body };
    calls.push(call);
    return answer(call) ?? new Response('not found', { status: 404 });
  };
  return { fetch, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const appWith = (fetch: FetchLike, secret: string | undefined = SECRET) =>
  createApp({ fetch, userFetch: fetch, now: () => 0 }, { CONFIG_SECRET: secret });

async function configure(
  app: ReturnType<typeof createApp>,
  path: string,
  form: Record<string, string>,
) {
  const response = await app.fetch(
    new Request(`https://addons.example${path}/configure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    }),
  );
  let html = await response.text();
  // Hardcover asks for the rows to show on a second page; take what it ticks.
  const draft = /name="draft" value="([^"]+)"/.exec(html)?.[1];
  if (draft) {
    const picks = new URLSearchParams({ draft });
    for (const [, name, value] of html.matchAll(
      /type="checkbox" name="([^"]+)" id="[^"]+" value="([^"]+)" checked/g,
    ))
      picks.append(name ?? '', value ?? '');
    html = await (
      await app.fetch(
        new Request(`https://addons.example${path}/configure`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: picks.toString(),
        }),
      )
    ).text();
  }
  // Empty when the page shows an error instead of a link.
  const url = /<code>([^<]+manifest\.json)<\/code>/.exec(html)?.[1] ?? '';
  return { response, html, url };
}

const event = (over: Partial<ScrobbleEvent> & Pick<ScrobbleEvent, 'event'>): ScrobbleEvent => ({
  eventId: `evt-${Math.random().toString(36).slice(2, 12)}`,
  at: Date.UTC(2026, 10, 17, 9),
  item: { type: 'audiobook', name: 'Walden', author: 'Henry David Thoreau', durationMs: 3_600_000 },
  positionMs: 600_000,
  ...over,
});

const post = (app: ReturnType<typeof createApp>, manifestUrl: string, events: ScrobbleEvent[]) =>
  app.fetch(
    new Request(manifestUrl.replace(/manifest\.json$/, 'scrobble'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events }),
    }),
  );

function sealerFor(secret: string, addon: string) {
  const sealer = createSealer(secret, addon);
  if (!sealer) throw new Error('no sealer');
  return sealer;
}

describe('sealed settings', () => {
  it('round-trips, and refuses tampering, other keys and other add-ons', async () => {
    const sealer = sealerFor(SECRET, 'hardcover');
    const sealed = await sealer.seal({ token: TOKEN_VALUE });
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain(TOKEN_VALUE);
    expect(await sealer.open(sealed)).toEqual({ token: TOKEN_VALUE });
    // A character in the middle: the last one can carry bits base64url decoders ignore, so
    // changing it sometimes leaves the bytes as they were.
    const at = Math.floor(sealed.length / 2);
    const flipped = sealed.slice(0, at) + (sealed[at] === 'A' ? 'B' : 'A') + sealed.slice(at + 1);
    expect(await sealer.open(flipped)).toBe(null);
    expect(await sealerFor(`${SECRET}x`, 'hardcover').open(sealed)).toBe(null);
    expect(await sealerFor(SECRET, 'gpodder').open(sealed)).toBe(null);
  });

  it('needs a long secret', () => {
    expect(createSealer(undefined, 'x')).toBe(null);
    expect(createSealer('short', 'x')).toBe(null);
  });
});

describe('configure pages', () => {
  it('serves a form with its own CSP and no caching', async () => {
    const app = appWith(fake(() => undefined).fetch);
    const response = await app.fetch(new Request('https://addons.example/hardcover/configure'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("base-uri 'none'");
    expect(response.headers.get('cache-control')).toBe('no-store');
    const html = await response.text();
    expect(html).toContain('<form method="post"');
    // How to get a token: a button to Hardcover's form with the scopes ticked, then the steps.
    expect(html).toContain(
      'class="button" href="https://hardcover.app/account/api/keys/new?scope=',
    );
    expect(html).toContain('<ol><li>');
    expect(html).toContain('hc_pat_');
    // Pages without a script keep the policy that allows none.
    expect(response.headers.get('content-security-policy')).not.toContain('script-src');
  });

  it('says so without a CONFIG_SECRET', async () => {
    const app = appWith(fake(() => undefined).fetch, '');
    const response = await app.fetch(new Request('https://addons.example/gpodder/configure'));
    expect(response.status).toBe(503);
  });

  it('asks to be configured first and refuses until it is', async () => {
    const app = appWith(fake(() => undefined).fetch);
    const manifest = await app.fetch(new Request('https://addons.example/hardcover/manifest.json'));
    const served = (await manifest.json()) as Manifest;
    expect(served.configurable).toBe(true);
    expect(served.behaviorHints).toMatchObject({ configurationRequired: true, health: true });
    for (const name of ['hardcover', 'gpodder']) {
      const health = await app.fetch(new Request(`https://addons.example/${name}/health`));
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: 'ok' });
    }
    const response = await post(app, 'https://addons.example/hardcover/manifest.json', [
      event({ event: 'start' }),
    ]);
    expect(response.status).toBe(403);
    const garbage = await app.fetch(
      new Request('https://addons.example/hardcover/v1.nope/manifest.json'),
    );
    expect(garbage.status).toBe(403);
  });
});

describe('Hardcover', () => {
  const TOKEN = 'Bearer eyJhbGciOiJIUzI1NiJ9.test-token';

  /** A small in-memory Hardcover: one user, one book found by ISBN. */
  function hardcover() {
    const state = {
      userBook: null as null | { id: number; status_id: number },
      read: null as null | Record<string, unknown>,
      updates: [] as Record<string, unknown>[],
    };
    const server = fake((call) => {
      if (call.url !== 'https://api.hardcover.app/v1/graphql') return undefined;
      if (call.headers.authorization !== TOKEN)
        return json({ errors: [{ message: 'invalid jwt' }] });
      const { query, variables } = JSON.parse(call.body ?? '{}') as {
        query: string;
        variables: Record<string, unknown>;
      };
      if (query.includes('query Me'))
        return json({ data: { me: [{ id: 7, username: 'reader' }] } });
      if (query.includes('query Lists'))
        return json({ data: { mine: [], followed: [], featured: [] } });
      if (query.includes('query WantToRead'))
        return json({ data: { user_books: [{ book: { id: 42 } }, { book: null }] } });
      if (query.includes('query Books'))
        return json({
          data: {
            books: [
              {
                id: 42,
                title: 'Walden',
                release_year: 1854,
                image: { url: 'https://assets.hardcover.app/walden.jpg' },
                contributions: [{ author: { name: 'Henry David Thoreau' } }],
              },
            ],
          },
        });
      if (query.includes('query Edition'))
        return json({
          data: { editions: variables.isbn === '9780141036144' ? [{ book_id: 42 }] : [] },
        });
      if (query.includes('query Search'))
        return json({
          data: { search: { results: JSON.stringify({ hits: [{ document: { id: '42' } }] }) } },
        });
      if (query.includes('query UserBook'))
        return json({
          data: {
            user_books: state.userBook
              ? [
                  {
                    ...state.userBook,
                    user_book_reads: state.read
                      ? [{ id: 900, finished_at: state.read.finished_at ?? null }]
                      : [],
                  },
                ]
              : [],
          },
        });
      if (query.includes('insert_user_book(')) {
        state.userBook = { id: 500, status_id: variables.status as number };
        return json({ data: { insert_user_book: { id: 500, error: null } } });
      }
      if (query.includes('update_user_book(')) {
        const object = variables.object as Record<string, unknown>;
        state.updates.push(object);
        if (state.userBook && typeof object.status_id === 'number')
          state.userBook.status_id = object.status_id;
        return json({ data: { update_user_book: { id: 500, error: null } } });
      }
      if (query.includes('insert_user_book_read')) {
        state.read = { ...(variables.read as Record<string, unknown>) };
        return json({ data: { insert_user_book_read: { id: 900, error: null } } });
      }
      if (query.includes('update_user_book_read')) {
        state.read = { ...state.read, ...(variables.object as Record<string, unknown>) };
        return json({ data: { update_user_book_read: { id: 900, error: null } } });
      }
      return json({ errors: [{ message: `unexpected ${query}` }] });
    });
    return { ...server, state };
  }

  it('checks the token while configuring and never puts it in the link', async () => {
    const { fetch } = hardcover();
    const app = appWith(fetch);
    const bad = await configure(app, '/hardcover', { token: 'Bearer wrong-token-0123456789' });
    expect(bad.response.status).toBe(400);
    expect(bad.html).toContain('did not accept the token');

    const good = await configure(app, '/hardcover', { token: TOKEN });
    expect(good.response.status).toBe(200);
    expect(good.url).toMatch(/^https:\/\/addons\.example\/hardcover\/e2\.[\w-]+\/manifest\.json$/);
    expect(good.html).not.toContain('test-token');
    // The link copies on a tap, through one inline script under a nonce.
    expect(good.html).toMatch(/<script nonce="[a-f0-9]{32}">/);
    expect(good.html).toContain('id="link"');
    // One tap back into the app, which asks before adding it.
    expect(good.html).toContain(`href="lelap://addon?manifest=${encodeURIComponent(good.url)}"`);
  });

  it('lists the Want to read shelf as a catalog', async () => {
    const { fetch } = hardcover();
    const app = appWith(fetch);
    const { url } = await configure(app, '/hardcover', { token: TOKEN });
    const manifest = (await (await app.fetch(new Request(url))).json()) as {
      catalogs: { shelf?: string }[];
    };
    expect(manifest.catalogs[0]?.shelf).toBe('want-to-read');
    const response = await app.fetch(
      new Request(url.replace('manifest.json', 'catalog/audiobook/want-to-read.json')),
    );
    expect(await response.json()).toEqual({
      metas: [
        {
          id: 'hardcover:42',
          type: 'audiobook',
          name: 'Walden',
          author: 'Henry David Thoreau',
          cover: 'https://assets.hardcover.app/walden.jpg',
          year: 1854,
        },
      ],
      cacheMaxAge: 0,
    });
  });

  it('moves a book to reading with its progress, then to read', async () => {
    const { fetch, state } = hardcover();
    const app = appWith(fetch);
    const { url } = await configure(app, '/hardcover', { token: TOKEN });
    const item = {
      type: 'audiobook' as const,
      name: 'Walden',
      externalIds: { isbn: '9780141036144' },
    };

    expect((await post(app, url, [event({ event: 'progress', item })])).status).toBe(200);
    expect(state.userBook).toEqual({ id: 500, status_id: 2 });
    expect(state.read).toEqual({ progress_seconds: 600, started_at: '2026-11-17' });

    // Sent twice after a lost answer: no second read is started.
    await post(app, url, [event({ event: 'progress', item, positionMs: 900_000 })]);
    await post(app, url, [event({ event: 'progress', item, positionMs: 900_000 })]);
    expect(state.read).toEqual({ progress_seconds: 900, started_at: '2026-11-17' });

    await post(app, url, [
      event({ event: 'finish', item, positionMs: 3_600_000, at: Date.UTC(2026, 10, 18) }),
      event({ event: 'pause', item, positionMs: 3_600_000, at: Date.UTC(2026, 10, 18, 0, 1) }),
    ]);
    expect(state.userBook?.status_id).toBe(3);
    expect(state.read).toMatchObject({ finished_at: '2026-11-18', progress_seconds: 3600 });
  });

  it('leaves a read book read when the listener carries on, and reads it again on a fresh start', async () => {
    const { fetch, state } = hardcover();
    const app = appWith(fetch);
    const { url } = await configure(app, '/hardcover', { token: TOKEN });
    const item = {
      type: 'audiobook' as const,
      name: 'Walden',
      externalIds: { isbn: '9780141036144' },
    };
    await post(app, url, [event({ event: 'finish', item, positionMs: 3_600_000 })]);
    expect(state.userBook?.status_id).toBe(3);
    const updates = state.updates.length;
    await post(app, url, [
      event({ event: 'start', item, resumed: true, at: Date.UTC(2026, 10, 18) }),
    ]);
    await post(app, url, [event({ event: 'progress', item, at: Date.UTC(2026, 10, 18, 1) })]);
    expect(state.userBook?.status_id).toBe(3);
    expect(state.updates.length).toBe(updates);
    await post(app, url, [
      event({ event: 'start', item, positionMs: 0, at: Date.UTC(2026, 10, 19) }),
    ]);
    expect(state.userBook?.status_id).toBe(2);
  });

  it('finds a book by title when it has no ISBN, and rates it', async () => {
    const { fetch, state } = hardcover();
    const app = appWith(fetch);
    const { url } = await configure(app, '/hardcover', { token: TOKEN });
    // Not on a shelf yet: a rating alone would put it on Read, so it waits.
    await post(app, url, [event({ event: 'rate', rating: 4, at: 1 })]);
    expect(state.userBook).toBeFalsy();
    await post(app, url, [
      event({ event: 'start', at: 2 }),
      event({ event: 'rate', rating: 4.5, at: 3 }),
    ]);
    expect(state.updates).toContainEqual({ rating: 4.5 });
    // Revision 10: a rate without a rating takes it back.
    await post(app, url, [event({ event: 'rate', at: 5 })]);
    expect(state.updates).toContainEqual({ rating: null });
  });

  it('ignores episodes', async () => {
    const { fetch, calls } = hardcover();
    const app = appWith(fetch);
    const { url } = await configure(app, '/hardcover', { token: TOKEN });
    const before = calls.length;
    await post(app, url, [event({ event: 'pause', item: { type: 'episode', name: 'Ep' } })]);
    // Not even the `me` lookup: configuring already learned it.
    expect(calls.length - before).toBe(0);
  });

  it('keeps the last state per book', () => {
    const item = { type: 'audiobook' as const, name: 'A' };
    const kept = latestPerItem([
      event({ event: 'pause', item, at: 3 }),
      event({ event: 'start', item, at: 1 }),
      event({ event: 'rate', item, at: 2, rating: 3 }),
    ]);
    // A fresh start then a pause stays a start, so a read book is read again.
    expect(kept.map((e) => e.event).sort()).toEqual(['rate', 'start']);
    const resumed = latestPerItem([
      event({ event: 'start', item, at: 1, resumed: true }),
      event({ event: 'pause', item, at: 2 }),
    ]);
    expect(resumed.map((e) => e.event)).toEqual(['pause']);
  });

  it('reads Typesense hits as text or JSON', () => {
    expect(firstSearchHit({ hits: [{ document: { id: 3 } }] })).toBe(3);
    expect(firstSearchHit('{"hits":[]}')).toBe(null);
  });
});

describe('gPodder', () => {
  const episode = {
    type: 'episode' as const,
    name: 'Episode 2',
    durationMs: 1_800_000,
    podcast: { feed: 'https://feeds.example.org/show.xml', title: 'Example Show' },
    episodeGuid: 'ep-2',
  };

  function server(flavor: 'gpodder' | 'nextcloud') {
    const uploads: Call[] = [];
    const { fetch, calls } = fake((call) => {
      if (call.url === 'https://feeds.example.org/old.xml')
        return new Response(null, { status: 301, headers: { location: '/show.xml' } });
      if (call.url === 'https://feeds.example.org/show.xml') return new Response(FEED);
      const expected =
        flavor === 'nextcloud'
          ? 'https://cloud.example.org/index.php/apps/gpoddersync/episode_action/create'
          : 'https://gpodder.example.org/api/2/episodes/me%40home.json';
      if (call.url !== expected) return undefined;
      if (call.headers.Authorization !== `Basic ${btoa(`me@home:${PASSWORD}`)}`)
        return new Response('no', { status: 401 });
      uploads.push(call);
      return json({ timestamp: 1, update_urls: [] });
    });
    return { fetch, calls, uploads };
  }

  it('reads enclosures by guid, decoding entities and CDATA', () => {
    const found = enclosuresByGuid(FEED);
    expect(found.get('ep-2')).toBe('https://media.example.org/ep2.mp3?a=1&b=2');
    expect(found.get('https://media.example.org/ep1.mp3')).toBe(
      'https://media.example.org/ep1.mp3',
    );
  });

  it('turns pauses into play actions with started, position and total in seconds', async () => {
    const { fetch } = server('gpodder');
    const actions = await playActions(
      fetch,
      [
        event({ event: 'start', item: episode, positionMs: 0 }),
        event({ event: 'pause', item: episode, positionMs: 125_400, sessionStartMs: 15_000 }),
        event({ event: 'pause', item: { ...episode, episodeGuid: 'unknown' } }),
      ],
      'Lelap/1',
    );
    expect(actions).toEqual([
      {
        podcast: 'https://feeds.example.org/show.xml',
        episode: 'https://media.example.org/ep2.mp3?a=1&b=2',
        guid: 'ep-2',
        action: 'play',
        timestamp: '2026-11-17T09:00:00',
        started: 15,
        position: 125,
        total: 1800,
      },
    ]);
  });

  it('follows a moved feed', async () => {
    const { fetch } = server('gpodder');
    const moved = { ...episode, podcast: { feed: 'https://feeds.example.org/old.xml' } };
    const actions = await playActions(fetch, [event({ event: 'finish', item: moved })], 'Lelap/1');
    expect(actions[0]?.episode).toBe('https://media.example.org/ep2.mp3?a=1&b=2');
  });

  for (const flavor of ['gpodder', 'nextcloud'] as const) {
    it(`uploads to a ${flavor} server with the sealed login`, async () => {
      const { fetch, uploads } = server(flavor);
      const app = appWith(fetch);
      const { url, html } = await configure(app, '/gpodder', {
        flavor,
        server:
          flavor === 'nextcloud' ? 'https://cloud.example.org/' : 'https://gpodder.example.org',
        username: 'me@home',
        password: PASSWORD,
      });
      expect(html).not.toContain(PASSWORD);
      expect(url).not.toBe('');
      // The empty check upload while configuring.
      expect(uploads).toHaveLength(1);
      const response = await post(app, url, [
        event({ event: 'progress', item: episode, positionMs: 60_000, sessionStartMs: 0 }),
      ]);
      expect(response.status).toBe(200);
      expect(JSON.parse(uploads[1]?.body ?? '[]')).toHaveLength(1);
    });
  }

  it('keeps links sealed before M102 working, and hears only the events it uses', async () => {
    const { fetch, uploads } = server('gpodder');
    const app = appWith(fetch);
    const sealed = await sealerFor(SECRET, 'gpodder').seal({
      flavor: 'gpodder',
      server: 'https://gpodder.example.org',
      username: 'me@home',
      password: PASSWORD,
    });
    const url = `https://addons.example/gpodder/${sealed}/manifest.json`;
    const manifest = (await (await app.fetch(new Request(url))).json()) as Manifest;
    expect(manifest.resources).toEqual([
      { name: 'scrobble', events: ['pause', 'progress', 'finish'] },
    ]);
    expect(manifest.protocolVersion).toBeGreaterThanOrEqual(10);
    const response = await post(app, url, [
      event({ event: 'progress', item: episode, positionMs: 60_000, sessionStartMs: 0 }),
    ]);
    expect(response.status).toBe(200);
    expect(uploads).toHaveLength(1);
  });

  it('refuses a wrong login while configuring', async () => {
    const { fetch } = server('gpodder');
    const app = appWith(fetch);
    const { response, html } = await configure(app, '/gpodder', {
      flavor: 'gpodder',
      server: 'https://gpodder.example.org',
      username: 'me@home',
      password: 'wrong',
    });
    expect(response.status).toBe(400);
    expect(html).toContain('did not accept the login');
  });

  it('takes only https server addresses', () => {
    expect(serverUrl('https://gpodder.net/')).toBe('https://gpodder.net');
    expect(() => serverUrl('http://gpodder.net')).toThrow('https');
    expect(() => serverUrl('https://me:pw@gpodder.net')).toThrow();
    expect(() => serverUrl('not a url')).toThrow();
  });
});

describe('enclosuresByGuid on long text', () => {
  it.each([
    ['items that never end', '<item>'.repeat(40_000)],
    ['enclosures that never close', `<item>${'<enclosure '.repeat(20_000)}</item>`],
    [
      'guids that never end',
      `<item><enclosure url="https://a.example/1.mp3"/>${'<guid>'.repeat(40_000)}</item>`,
    ],
  ])('reads %s in time', (_, xml) => {
    const from = performance.now();
    enclosuresByGuid(xml);
    // Reading is linear and takes a few ms; the limit leaves room for a busy CI.
    expect(performance.now() - from).toBeLessThan(500);
  });
});

describe('enclosuresByGuid', () => {
  const AUDIO = 'https://a.example/1.mp3';
  const item = (before: string, enclosure = `<enclosure url="${AUDIO}"/>`) =>
    enclosuresByGuid(`<item>${before}${enclosure}<guid>g</guid></item>`).get('g');

  it('ignores a `url=` outside the enclosure, also one whose quote never closes', () => {
    expect(item('<description>Set the server url=" in settings.</description>')).toBe(AUDIO);
    expect(item('<a href="https://share.example/?url=">Share</a>')).toBe(AUDIO);
    expect(item('<media url="https://a.example/other.mp3"/>')).toBe(AUDIO);
  });

  it('reads an address after a `>` in another enclosure’s value, and with single quotes', () => {
    expect(item('', `<enclosure type="x"/><enclosure url = '${AUDIO}?a>b' type="x"/>`)).toBe(
      `${AUDIO}?a>b`,
    );
  });
});
