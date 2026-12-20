// The add-on protocol as zod schemas: manifests, catalogs, metas, streams and more.
import { z } from 'zod';

/**
 * The protocol's major version; manifests declare it as `protocol`. It changes only for a breaking
 * change, and an app refuses a manifest whose `protocol` it does not know.
 */
export const PROTOCOL_VERSION = 1;

/**
 * The newest revision of protocol 1 this SDK knows; manifests declare it as `protocolVersion`.
 * Revisions only add things, so an older app ignores what it does not know. Absent means 1.
 * 2 adds `behaviorHints` (a `/configure` page, sign-in) and `GET /health`; 3 adds `artwork`; 4
 * adds `badges` on items; 5 adds `settings`, stream `headers` and the `library` resource for
 * add-ons inside the app; 6 adds a library's sealed `query`, a file's `downloadUrl` and `place`, and
 * the `place` resource, for add-ons inside the app; 7 adds `signin` settings and the `signin`
 * resource (a code the listener enters on a website) and a library's `webQuery`, for add-ons inside
 * the app; 8 lets an add-on inside the app with `settings` and `scrobble` but no `library` be set up
 * under Settings → Library and sources → Add-ons, its settings reaching its `scrobble` calls; 9 adds `editions` on a meta,
 * `resumed` on a scrobble event and `next` for a library listed in pages, and hands the settings of
 * an add-on inside the app without `library` to every one of its calls; 10 adds `events` on the
 * `scrobble` resource, sends `rate` (without `rating` when the listener takes it back), sends
 * `resumed` only to an add-on that heard of the book before, and `sessionStartMs` on every
 * `finish` that ends a session; 11 adds a library's `settings`, the `locate` resource, `choice`
 * settings and the `settings` resource that lists their options, for add-ons inside the app, and
 * the `series` resource: every book of a series, in order; 12 adds `transcripts` on a stream part;
 * 13 adds a library file's `description`, `language`, `series` and `ref`, a library's `digest`
 * login, and each file's `durationMs` and `ref` in a place report; 14 adds a stream's
 * `availability`, `format`, `language`, `releaseId` and `live`, parts without `durationMs`, `refreshAfter`
 * on a stream response, `503` with `Retry-After` from audio that is still preparing, and the
 * meta's chapters for a multi-part stream whose parts add up to the meta's length; 15 adds the
 * `Lelap-Protocol` header with the app's revision on every resource request to an add-on that
 * declares 15 or higher, `minProtocolVersion` on the manifest and `426 Upgrade Required` for an
 * app the add-on refuses.
 */
export const LATEST_PROTOCOL_VERSION = 15;

/**
 * Since revision 15: the request header that carries the app's own revision, such as `15`. The
 * app sends it on every resource request, never on the manifest or on audio, and only to an add-on
 * whose manifest declares revision 15 or higher: on the web a custom header asks for a CORS
 * preflight, which older add-ons may not answer. Without it, the app is at revision 14 or older.
 */
export const PROTOCOL_HEADER = 'Lelap-Protocol';

/** The first revision whose add-ons are sent `PROTOCOL_HEADER`. */
export const PROTOCOL_HEADER_SINCE = 15;

/**
 * The app's revision from a `Lelap-Protocol` header: a whole number from 1 up, else undefined, as
 * if the header were absent.
 */
export function parseAppProtocol(value: string | null | undefined): number | undefined {
  const text = (value ?? '').trim();
  if (!/^\d{1,6}$/.test(text)) return undefined;
  const revision = Number(text);
  return revision >= 1 ? revision : undefined;
}

export const CONTENT_TYPES = ['audiobook', 'podcast', 'episode'] as const;
export const ContentType = z.enum(CONTENT_TYPES);
export type ContentType = z.infer<typeof ContentType>;

export const RESOURCES = [
  'catalog',
  'meta',
  'stream',
  'scrobble',
  'artwork',
  'library',
  'place',
  'signin',
  'locate',
  'series',
  'settings',
] as const;
export const ResourceName = z.enum(RESOURCES);
export type ResourceName = z.infer<typeof ResourceName>;

/** `prefix:value`, such as `ol:OL69612W` or `librivox:secret_garden_librivox`. */
export const ItemId = z
  .string()
  .min(3)
  .max(512)
  .regex(/^[a-z][a-z0-9_-]*:.+$/, 'IDs look like prefix:value');

const Url = z.url({ protocol: /^https?$/ });
const Duration = z.number().int().nonnegative();

export const CatalogExtra = z.object({
  /** `search`, `genre` and `skip` are the extras the app understands. */
  name: z.string().min(1),
  isRequired: z.boolean().optional(),
  /** Allowed values, for `genre`. */
  options: z.array(z.string()).optional(),
});
export type CatalogExtra = z.infer<typeof CatalogExtra>;

export const CatalogDefinition = z.object({
  type: ContentType,
  id: z.string().min(1),
  name: z.string().min(1),
  extra: z.array(CatalogExtra).optional(),
  /**
   * What the list means to the listener, so the app can place it. `want-to-read` is a shelf of
   * books they want to read, shown on Home. Unknown values are kept and ignored.
   */
  shelf: z.string().min(1).optional(),
});
export type CatalogDefinition = z.infer<typeof CatalogDefinition>;

export const SCROBBLE_EVENTS = ['start', 'progress', 'pause', 'finish', 'abandon', 'rate'] as const;
export const ScrobbleEventName = z.enum(SCROBBLE_EVENTS);
export type ScrobbleEventName = z.infer<typeof ScrobbleEventName>;

export const ResourceDefinition = z.union([
  ResourceName,
  z.object({
    name: ResourceName,
    types: z.array(ContentType).optional(),
    idPrefixes: z.array(z.string().min(1)).optional(),
    /**
     * Since revision 10, for `scrobble`: the events the add-on uses, such as `['finish', 'rate']`.
     * The app sends only these, and says by the rating control which add-ons hear a rating.
     * Absent means every event. Other resources ignore it.
     */
    events: z.array(ScrobbleEventName).min(1).optional(),
  }),
]);
export type ResourceDefinition = z.infer<typeof ResourceDefinition>;

export const BehaviorHints = z.object({
  /** The add-on has a `/configure` page next to its manifest. */
  configurable: z.boolean().optional(),
  /**
   * The add-on does nothing useful until it is configured: the app opens `/configure` instead of
   * installing this manifest. The manifest the configure page hands back leaves it out.
   */
  configurationRequired: z.boolean().optional(),
  /** The add-on answers `GET /health`. */
  health: z.boolean().optional(),
});
export type BehaviorHints = z.infer<typeof BehaviorHints>;

// The app sets these itself, so an add-on can't: they would break playback or reach the app's
// own cookies and proxies.
const RESERVED_HEADERS = new Set([
  'host',
  'cookie',
  'content-length',
  'range',
  'connection',
  'transfer-encoding',
  'te',
  'upgrade',
  'proxy-authorization',
  'origin',
  'referer',
  'user-agent',
  'accept-encoding',
  // Where the app keeps a library's `digest` login on its way to the native code (revision 13).
  'x-lelap-digest',
]);

/**
 * Since revision 5: request headers the app sends with audio, such as `Authorization`. Only add-ons
 * inside the app may send them, since their answers never leave the phone; the app sends them
 * only to the add-on's own hosts. At most 16, each value visible ASCII.
 */
export const RequestHeaders = z
  .record(
    z
      .string()
      .regex(/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/, 'Not a header name')
      .refine((name) => !RESERVED_HEADERS.has(name.toLowerCase()), 'The app sets this header'),
    z
      .string()
      .max(4096)
      .regex(/^[\t\x20-\x7e]*$/, 'Header values are visible ASCII'),
  )
  .refine((headers) => Object.keys(headers).length <= 16, 'At most 16 headers');
export type RequestHeaders = z.infer<typeof RequestHeaders>;

/**
 * Since revision 6: query parameters the app adds to the address of every file and download of a
 * library (a folder's `cover.jpg` too), for servers that take a login only there, such as the
 * Subsonic API. Sealed like headers, never stored in a file's address, and added only on the
 * add-on's own hosts. A file's `cover` is shown as it is, without them. At most 16.
 */
export const QueryParams = z
  .record(
    z.string().regex(/^[A-Za-z0-9_.~-]{1,64}$/, 'Not a query parameter name'),
    z
      .string()
      .max(1024)
      .refine(
        (value) => [...value].every((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) !== 0x7f),
        'Query values have no control characters',
      ),
  )
  .refine((query) => Object.keys(query).length <= 16, 'At most 16 query parameters');
export type QueryParams = z.infer<typeof QueryParams>;

export const SETTING_TYPES = ['text', 'url', 'password', 'signin', 'choice'] as const;

const noControl = (value: string) =>
  [...value].every((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) !== 0x7f);

/**
 * Since revision 11: one option of a `choice` setting. `value` is what the add-on gets back, such
 * as a library's name or ID; `label` is what the listener reads.
 */
export const ChoiceOption = z.object({
  value: z
    .string()
    .min(1)
    .max(200)
    .refine(noControl, 'Values have no control characters')
    .refine((value) => value === value.trim(), 'Values have no spaces at the ends'),
  label: z.string().min(1).max(120),
  /** A short line under the label, such as what the library holds. */
  detail: z.string().max(200).optional(),
});
export type ChoiceOption = z.infer<typeof ChoiceOption>;

const distinctValues = (options: ChoiceOption[]) =>
  new Set(options.map((o) => o.value)).size === options.length;

/**
 * Since revision 5: one field of the form the app shows when the listener adds an add-on inside
 * the app as a server, such as its address, a user name or a password. The values stay sealed on
 * the phone and reach only that add-on's calls (see `Manifest.settings`).
 */
export const SettingField = z
  .object({
    /** The key in `settings`: a letter, then letters, digits or `_`. */
    key: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/, 'Keys are a letter, then letters, digits or _'),
    label: z.string().min(1).max(80),
    /**
     * `url` is an http or https address; `password` is hidden as it is typed. `signin` (revision 7)
     * is never typed: the app shows a sign-in button, and the add-on's `signin` resource fills the
     * value, which is sealed like a password.
     */
    type: z.enum(SETTING_TYPES),
    /** Fields are optional unless this is true. */
    required: z.boolean().optional(),
    placeholder: z.string().max(200).optional(),
    /** A short line under the field. */
    help: z.string().max(300).optional(),
    /**
     * For `url`: the add-on may reach this address's host for this server, as if it were in
     * `sandbox.hosts`. The listener typed it, so the listener chose it.
     */
    host: z.boolean().optional(),
    /**
     * For `choice` (revision 11): the options to pick from. Without them, the app asks the
     * add-on's `settings` resource, such as for the libraries a server has after signing in.
     */
    options: z.array(ChoiceOption).max(200).optional(),
    /**
     * For `choice`: the listener may pick several. The value is then the picked values, one per
     * line; `choiceValues` splits it.
     */
    multiple: z.boolean().optional(),
  })
  .refine((field) => field.host !== true || field.type === 'url', {
    message: 'Only url fields can grant a host',
    path: ['host'],
  })
  .refine(
    (field) =>
      field.type === 'choice' || (field.options === undefined && field.multiple === undefined),
    { message: 'Only choice fields have options', path: ['options'] },
  )
  .refine((field) => distinctValues(field.options ?? []), {
    message: 'Option values must differ',
    path: ['options'],
  });
export type SettingField = z.infer<typeof SettingField>;

const resourceNames = (resources: ResourceDefinition[]) =>
  resources.map((r) => (typeof r === 'string' ? r : r.name));

export const Manifest = z
  .object({
    /** Reverse DNS, such as `org.example.myaddon`. */
    id: z.string().min(3),
    version: z.string().regex(/^\d+\.\d+\.\d+/, 'Use semantic versioning'),
    protocol: z.literal(PROTOCOL_VERSION),
    /** The protocol revision the add-on is written for; absent means 1. */
    protocolVersion: z.number().int().min(1).optional(),
    /**
     * Since revision 15: the lowest app revision the add-on works with. An older app that knows
     * the field asks the add-on nothing and tells the listener to update Lelap; one before
     * revision 15 doesn't know it, so the add-on answers it `426 Upgrade Required`.
     */
    minProtocolVersion: z.number().int().min(1).optional(),
    name: z.string().min(1),
    description: z.string(),
    logo: Url.optional(),
    types: z.array(ContentType).min(1),
    resources: z.array(ResourceDefinition).min(1),
    /** Prefixes of the IDs this add-on answers `meta` and `stream` for. */
    idPrefixes: z.array(z.string().min(1)).optional(),
    catalogs: z.array(CatalogDefinition),
    /** Protocol 1.1 spelling of `behaviorHints.configurable`; still read, so older add-ons work. */
    configurable: z.boolean().optional(),
    /** Since revision 2. Unknown hints are ignored. */
    behaviorHints: BehaviorHints.optional(),
    /**
     * Since revision 3, for add-ons that run inside the app (a single JavaScript file) instead of on
     * a server. `hosts` are the only places the app fetches for it, such as `192.168.1.20:8096` or
     * `*.local`; nothing else is reachable.
     */
    sandbox: z.object({ hosts: z.array(z.string().min(1)).max(32) }).optional(),
    /**
     * Since revision 5, for add-ons inside the app only: the form the app shows when the listener
     * adds the add-on as a server. The values reach its `library` calls as `settings`. Since
     * revision 8, an add-on with `scrobble` and no `library` is set up with this form under
     * Settings → Library and sources → Add-ons instead, and the values reach its `scrobble` calls. Since revision 9,
     * every add-on with settings and no `library` is set up there, and the values reach all of its
     * calls: `catalog`, `meta`, `stream`, `artwork` and `scrobble`.
     */
    settings: z.array(SettingField).max(12).optional(),
  })
  .superRefine((manifest, context) => {
    // Settings and libraries are for add-ons on the phone: a web add-on keeps its settings in its
    // address (a configure page), and its answers pass through the network.
    if (!manifest.sandbox && manifest.settings) {
      context.addIssue({
        code: 'custom',
        path: ['settings'],
        message: 'Only add-ons inside the app have settings',
      });
    }
    if (!manifest.sandbox && resourceNames(manifest.resources).includes('library')) {
      context.addIssue({
        code: 'custom',
        path: ['resources'],
        message: 'Only add-ons inside the app list a library',
      });
    }
    if (!manifest.sandbox && resourceNames(manifest.resources).includes('place')) {
      context.addIssue({
        code: 'custom',
        path: ['resources'],
        message: 'Only add-ons inside the app keep places',
      });
    }
    if (!manifest.sandbox && resourceNames(manifest.resources).includes('locate')) {
      context.addIssue({
        code: 'custom',
        path: ['resources'],
        message: 'Only add-ons inside the app locate their files',
      });
    }
    const keys = (manifest.settings ?? []).map((f) => f.key);
    if (new Set(keys).size !== keys.length) {
      context.addIssue({ code: 'custom', path: ['settings'], message: 'Setting keys must differ' });
    }
    const signins = (manifest.settings ?? []).filter((f) => f.type === 'signin').length;
    const signs = resourceNames(manifest.resources).includes('signin');
    if (!manifest.sandbox && signs) {
      context.addIssue({
        code: 'custom',
        path: ['resources'],
        message: 'Only add-ons inside the app sign in',
      });
    }
    if (signins > 1 || (signins === 1 && !signs)) {
      context.addIssue({
        code: 'custom',
        path: ['settings'],
        message: 'One signin field at most, with the signin resource',
      });
    }
    const lists = resourceNames(manifest.resources).includes('settings');
    if (!manifest.sandbox && lists) {
      context.addIssue({
        code: 'custom',
        path: ['resources'],
        message: 'Only add-ons inside the app list setting options',
      });
    }
    (manifest.settings ?? []).forEach((field, index) => {
      if (field.type === 'choice' && field.options === undefined && !lists) {
        context.addIssue({
          code: 'custom',
          path: ['settings', index, 'options'],
          message: 'A choice field needs options or the settings resource',
        });
      }
    });
  });
export type Manifest = z.infer<typeof Manifest>;

/**
 * Since revision 4: what the app may draw on an item's cover, as data. The app draws every badge
 * in one style, adds its own (finished, progress) and lets the listener turn them off, so send
 * plain covers without text baked in. Unknown fields are ignored.
 */
export const Badges = z.object({
  /** The average rating from 0 to 5 stars, such as `4.5`; leave it out when few have rated. */
  rating: z.number().min(0).max(5).optional(),
  /** For a podcast: episodes the add-on counts as new, such as those from the last week. */
  newEpisodes: z.number().int().nonnegative().optional(),
});
export type Badges = z.infer<typeof Badges>;

export const MetaPreview = z.object({
  id: ItemId,
  type: ContentType,
  name: z.string().min(1),
  author: z.string().optional(),
  cover: Url.optional(),
  description: z.string().optional(),
  year: z.number().int().optional(),
  durationMs: Duration.optional(),
  /** Since revision 4. A malformed one is dropped, not the item: badges are only decoration. */
  badges: Badges.optional().catch(undefined),
});
export type MetaPreview = z.infer<typeof MetaPreview>;

/** An empty `title` is named by the app, “Chapter 3”, in the listener's language. */
export const Chapter = z.object({ title: z.string(), startMs: Duration });
export type Chapter = z.infer<typeof Chapter>;

export const Episode = z.object({
  id: ItemId,
  title: z.string(),
  /** ISO 8601. */
  released: z.string().optional(),
  durationMs: Duration.optional(),
  description: z.string().optional(),
});
export type Episode = z.infer<typeof Episode>;

/** A series the work belongs to; `position` is a label such as `1` or `2.5`. */
export const Series = z.object({ name: z.string().min(1), position: z.string().optional() });
export type Series = z.infer<typeof Series>;

/**
 * Since revision 9: one edition of a work, such as an audiobook from one publisher with one
 * narrator. The item page lists them and lets the listener choose one; the app then shows its
 * cover, year and narrators, and asks add-ons for audio by its `externalIds` too.
 */
export const Edition = z.object({
  /** Stable within the item, such as an Open Library edition key or an ASIN; the app keeps the choice by it. */
  key: z.string().min(1).max(256),
  /** What sets it apart, such as `Blackstone Audio, 2010`. */
  name: z.string().min(1).max(200),
  year: z.number().int().optional(),
  narrators: z.array(z.string()).max(20).optional(),
  publisher: z.string().max(200).optional(),
  /** BCP 47 or ISO 639 code. */
  language: z.string().optional(),
  cover: Url.optional(),
  durationMs: Duration.optional(),
  /** This edition's own IDs, such as `{ asin: 'B002UZMLXM', isbn: '9781441709530' }`. */
  externalIds: z.record(z.string(), z.string()).optional(),
});
export type Edition = z.infer<typeof Edition>;

export const Meta = MetaPreview.extend({
  narrators: z.array(z.string()).optional(),
  /** Main series first. */
  series: z.array(Series).optional(),
  /** BCP 47 or ISO 639 code. */
  language: z.string().optional(),
  genres: z.array(z.string()).optional(),
  /**
   * On the whole-book timeline. The app uses them for a stream without its own chapters when the
   * stream's length matches `durationMs`.
   */
  chapters: z.array(Chapter).optional(),
  /** The same work under other prefixes, such as `{ ol: 'OL69612W', asin: 'B002UZMLXM' }`. */
  externalIds: z.record(z.string(), z.string()).optional(),
  episodes: z.array(Episode).optional(),
  /** A page about the item on the source's own site. */
  link: Url.optional(),
  /** A podcast's RSS feed. The app subscribes to it and reads it directly. */
  feed: Url.optional(),
  /**
   * Since revision 9: the work's editions, the one the meta describes first. At most 100. A list
   * that does not fit is dropped, not the item: the item page works without it.
   */
  editions: z.array(Edition).max(100).optional().catch(undefined),
});
export type Meta = z.infer<typeof Meta>;

/**
 * Since revision 12: a transcript of one part, shaped like a feed's `podcast:transcript`. `type`
 * is its MIME type, such as `text/plain`, `text/vtt` or `application/json`.
 */
export const PartTranscript = z.object({
  url: Url,
  type: z.string().min(1).max(100),
  /** Such as `en`. */
  language: z.string().min(1).max(35).optional(),
});
export type PartTranscript = z.infer<typeof PartTranscript>;

export const StreamPart = z.object({
  url: Url,
  title: z.string().optional(),
  /** Required before revision 14; without it the app measures the part when it opens it. */
  durationMs: Duration.optional(),
  size: z.number().int().nonnegative().optional(),
  /**
   * Since revision 12: the part's transcripts, one per format and language, at most 10. A list
   * that does not fit is dropped, not the part: it plays without one.
   */
  transcripts: z.array(PartTranscript).max(10).optional().catch(undefined),
});
export type StreamPart = z.infer<typeof StreamPart>;

export const STREAM_AVAILABILITY = ['ready', 'preparing'] as const;
export type StreamAvailability = (typeof STREAM_AVAILABILITY)[number];

/** Stream formats the app knows; `lelap-sdk check` warns of others. */
export const STREAM_FORMATS = [
  'aac',
  'alac',
  'flac',
  'm4a',
  'm4b',
  'mp3',
  'mp4',
  'oga',
  'ogg',
  'opus',
  'wav',
  'webm',
  'wma',
] as const;

/** A lowercase URN, as `releaseId` takes it. */
export const RELEASE_ID = /^urn:[a-z0-9][a-z0-9-]{0,31}:[^\sA-Z]+$/;

/** How long the app waits for a preparing stream at least and at most, in seconds. */
export const RETRY_AFTER_MIN_S = 5;
export const RETRY_AFTER_MAX_S = 3600;

/** The longest `refreshAfter` the test kit takes without a warning, in seconds. */
export const REFRESH_AFTER_MAX_S = 30;

const StreamBase = z.object({
  /** Stable for this source and item; the app keys saved places on it. */
  sourceKey: z.string().min(1).max(256),
  /** Who provides it, such as `LibriVox`. */
  name: z.string().min(1),
  /** What makes it different from other streams, such as the reader. */
  title: z.string().optional(),
  mime: z.string().optional(),
  /** Bits per second, such as `64000`. */
  bitrate: z.number().int().positive().optional(),
  size: z.number().int().nonnegative().optional(),
  downloadable: z.boolean().optional(),
  /**
   * Since revision 5, from add-ons inside the app only: sent with every request for this stream's
   * audio, on the phone, and only to the add-on's own hosts. A web add-on's stream with headers is
   * refused.
   */
  headers: RequestHeaders.optional(),
  /**
   * Since revision 14: `preparing` when the audio isn't there yet, such as an archive item whose
   * files are still being made. Its URL answers `503` with `Retry-After` until it is ready, and
   * the app waits and tries again. Absent means `ready`. An unknown value counts as `ready`.
   */
  availability: z.enum(STREAM_AVAILABILITY).optional().catch(undefined),
  /**
   * Since revision 14: the file format in lowercase, such as `m4b`, `mp3` or `flac`. `mime` can't
   * tell M4B from M4A. See `STREAM_FORMATS` for the ones the app knows.
   */
  format: z.string().min(1).max(20).optional(),
  /** Since revision 14: the recording's language, BCP 47 as on metas, such as `en`. */
  language: z.string().min(1).max(35).optional(),
  /**
   * Since revision 14: the same for the same files across add-ons, so the app can show them as
   * one. A lowercase URN, `urn:<namespace>:<id>`, at most 200 characters, compared as a whole;
   * use the form the source already has, such as `urn:ia:<item>`. Leave it out when the source
   * has no shared ID.
   */
  releaseId: z.string().min(1).max(200).optional(),
  /**
   * Since revision 14: a live stream, such as a radio station. The app keeps no place, progress or
   * finish, sends at most a `start` scrobble event, hides seeking and speed, and never downloads it.
   */
  live: z.boolean().optional(),
});

export const SingleFileStream = StreamBase.extend({
  url: Url,
  durationMs: Duration.optional(),
  chapters: z.array(Chapter).optional(),
});

export const MultiPartStream = StreamBase.extend({
  parts: z.array(StreamPart).min(1),
});

// Parts first: a stream that wrongly sends both `parts` and `url` plays its parts.
export const Stream = z.union([MultiPartStream, SingleFileStream]);
export type Stream = z.infer<typeof Stream>;

const CacheMaxAge = z.number().int().nonnegative().optional();

/** A stream as a web add-on may send it: without `headers`. */
export const WebStream = Stream.refine((stream) => stream.headers === undefined, {
  message: 'Only add-ons inside the app may send headers',
  path: ['headers'],
});

export const CatalogResponse = z.object({
  metas: z.array(MetaPreview),
  cacheMaxAge: CacheMaxAge,
});
export type CatalogResponse = z.infer<typeof CatalogResponse>;

export const MetaResponse = z.object({ meta: Meta, cacheMaxAge: CacheMaxAge });
export type MetaResponse = z.infer<typeof MetaResponse>;

/**
 * Since revision 14: the answer is incomplete, such as a slow search still running. While the
 * item page is open, the app asks once more after this many seconds, skipping its own cache, and
 * adds new streams below those shown. Keep it short; `lelap-sdk check` warns above 30.
 */
const RefreshAfter = z.number().int().positive().max(3600).optional();

export const StreamResponse = z.object({
  streams: z.array(Stream),
  cacheMaxAge: CacheMaxAge,
  refreshAfter: RefreshAfter,
});
export type StreamResponse = z.infer<typeof StreamResponse>;

/** What a web add-on may answer for streams: no stream carries `headers`. */
export const WebStreamResponse = z.object({
  streams: z.array(WebStream),
  cacheMaxAge: CacheMaxAge,
  refreshAfter: RefreshAfter,
});

// No empty, `.` or `..` segments: the path names a place in the library, never a way out of it.
const LibraryPath = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (path) => path.split('/').every((part) => part !== '' && part !== '.' && part !== '..'),
    'Paths are folders and a file name, separated by /',
  );

/**
 * Since revision 6: where the listener is in one file, as the source keeps it (a server's bookmark).
 * The app takes the newest place of a book, its own or the source's.
 */
export const LibraryPlace = z.object({
  positionMs: Duration,
  /** When the place was saved, as Unix time in milliseconds. */
  at: z.number().int().nonnegative(),
  /** The file was played to its end. */
  played: z.boolean().optional(),
});
export type LibraryPlace = z.infer<typeof LibraryPlace>;

/**
 * Since revision 5: one file of the listener's library, as an add-on inside the app lists it. The
 * app makes books from these as from a folder on the phone: a folder of audio files is a book, an
 * audio file on its own is a book, and `cover.jpg` and friends in a folder are its cover.
 */
export const LibraryFile = z.object({
  /** Folders and the file name with its extension, such as `Frances Hodgson Burnett/The Secret Garden/01.mp3`. */
  path: LibraryPath,
  url: Url,
  size: z.number().int().nonnegative().optional(),
  /** Unix time in milliseconds. A changed size or time makes the app read the file's tags again. */
  modifiedAt: z.number().int().nonnegative().optional(),
  /**
   * The file's length. With it, the app takes the tags below as they are and doesn't read the
   * file; without it, the app reads the tags from the file itself, and the tags below fill in
   * what the file lacks (a browser reads only the length).
   */
  durationMs: Duration.optional(),
  title: z.string().optional(),
  /** The book's title. */
  album: z.string().optional(),
  artist: z.string().optional(),
  /** The book's author. */
  albumArtist: z.string().optional(),
  chapters: z.array(Chapter).optional(),
  /** `isbn:…`, `asin:…` and the like, so the app can link the book to its work. */
  ids: z.array(z.string().min(3).max(128)).max(16).optional(),
  /** A cover for the file's book, when it has none of its own. */
  cover: Url.optional(),
  /**
   * Since revision 6: where the app downloads the file from, when not from `url`, such as a
   * server's download address next to its streaming one. On the add-on's own hosts only.
   */
  downloadUrl: Url.optional(),
  /** Since revision 6: the listener's place in this file as the source keeps it. */
  place: LibraryPlace.optional(),
  /** Since revision 13: what the book is about, as plain text. From the book's first file. */
  description: z.string().max(10_000).optional(),
  /** Since revision 13: the book's language, BCP 47 or ISO 639, such as `en` or `da`. */
  language: z.string().min(2).max(35).optional(),
  /** Since revision 13: the book's series, the main one first, like a meta's. */
  series: z.array(Series).max(8).optional(),
  /**
   * Since revision 13: the add-on's own note for this file, such as where the server keeps its
   * place, handed back in place reports. Never shown; stored with the file.
   */
  ref: z.string().min(1).max(1024).optional(),
});
export type LibraryFile = z.infer<typeof LibraryFile>;

/** Since revision 5: `GET /library/audiobook/all.json`, every file of the listener's library. */
export const LibraryResponse = z.object({
  files: z.array(LibraryFile).max(50_000),
  /** Sent with every request for these files on the phone, and only to the add-on's own hosts. */
  headers: RequestHeaders.optional(),
  /**
   * Since revision 13: a login the app answers with HTTP Digest (RFC 7616) on the phone, for each
   * request to the add-on's own hosts, such as a Calibre content server's default without https.
   * Sealed like `headers`. A browser can't use it.
   */
  digest: z
    .object({
      username: z.string().min(1).max(256),
      password: z.string().max(1024),
    })
    .optional(),
  /** Since revision 6: added to every address of these files, only on the add-on's own hosts. */
  query: QueryParams.optional(),
  /**
   * Since revision 7: added instead of `headers` where the app can't send headers, such as a
   * browser's audio element, so a server that also takes its login in the address plays there.
   * Sealed like `query`, on the add-on's own hosts only.
   */
  webQuery: QueryParams.optional(),
  /**
   * Since revision 9: there are more files. The app asks `library` again with this value as
   * `args.library.cursor` and adds the next page's files to these, up to 1,000 pages. Each page
   * needs a value of its own: a list that repeats one, or goes past the limit, is not used at
   * all, so books are never taken for gone. `headers`, `query` and `webQuery` come from the first
   * page. An app before revision 9 ignores it and keeps the first page, so put the most useful
   * files there.
   */
  next: z.string().min(1).max(1024).optional(),
  /**
   * Since revision 11: new values for the add-on's own settings fields, by key, such as a server's
   * new address that its account service names. The app saves them before it reads `files`, so
   * files on a new address are kept. Address fields that grant a host change only for the add-ons
   * that come with the app. When the listing has no files and the values changed, the app asks
   * `library` once more with them; a listing with `settings` and still no files keeps the
   * library as it was. From the first page only.
   */
  settings: z.record(z.string(), z.string().max(4096)).optional(),
  cacheMaxAge: CacheMaxAge,
});
export type LibraryResponse = z.infer<typeof LibraryResponse>;

const PlaceFile = z.object({ path: LibraryPath, url: Url });

/** Since revision 13, in a place report: the file's length as the app knows it, and its `ref`. */
const ReportedFile = PlaceFile.extend({
  durationMs: Duration.optional(),
  ref: z.string().min(1).max(1024).optional(),
});

/**
 * Since revision 6, for add-ons with the `place` resource: what the app hands the add-on's `place`
 * handler, next to `settings`, when the listener's place in one of its library's books moves. The
 * app sends one at start and pause, about every five minutes while playing, and at the end.
 */
export const PlaceReport = z.object({
  /** The file the listener is in, as the library listed it (its address without `query`). */
  file: ReportedFile,
  /** Every file of the book, in order, so the add-on can tidy places it kept for the others. */
  files: z.array(ReportedFile).max(5000),
  /** Where the listener is in `file`. */
  positionMs: Duration,
  /** When, as Unix time in milliseconds. */
  at: z.number().int().nonnegative(),
  /** The listener reached the end of the book. */
  finished: z.boolean(),
});
export type PlaceReport = z.infer<typeof PlaceReport>;

/**
 * Since revision 11, for add-ons with `library` and the `locate` resource: what the app hands the
 * add-on's `locate` handler, next to `settings`, before it streams a book of its library. The
 * files are those of the book, in order, as the library listed them.
 */
export const LocateRequest = z.object({
  files: z.array(PlaceFile).min(1).max(5000),
});
export type LocateRequest = z.infer<typeof LocateRequest>;

/**
 * Since revision 11: the answer to `locate`, the addresses to stream the book's files from now,
 * such as on the server's address that answers away from home. Each `url` must be on one of the
 * add-on's hosts. A file left out streams from its listed address without the library's
 * `headers`, `query` and `webQuery`, such as when another server answers there. When the call
 * fails or takes longer than 8 seconds, the app streams from the listed addresses as before.
 */
export const LocateResponse = z.object({
  files: z.array(PlaceFile).max(5000),
});
export type LocateResponse = z.infer<typeof LocateResponse>;

/**
 * Since revision 11: one book of a series, as the `series` resource lists it. `position` is the
 * series' own label, such as `1` or `0.5`; `released` is an ISO 8601 date or a year.
 */
export const SeriesListVolume = z.object({
  title: z.string().min(1).max(500),
  /**
   * The title by language (BCP 47 or ISO 639), such as `{ da: 'Kvinden i buret', en: 'The Keeper
   * of Lost Causes' }`, so the app can name a missing book in the language of the books it has.
   */
  titles: z.record(z.string().min(2).max(35), z.string().min(1).max(500)).optional(),
  position: z.string().min(1).max(20).optional(),
  released: z
    .string()
    .regex(/^\d{4}(-\d{2}(-\d{2})?)?$/, 'A year or a date such as 1997-06-26')
    .optional(),
  /** The work's own IDs, such as `{ wikidata: 'Q43361', ol: 'OL82563W' }`. */
  externalIds: z.record(z.string(), z.string()).optional(),
});
export type SeriesListVolume = z.infer<typeof SeriesListVolume>;

/** Since revision 11: a whole series, its books in the order the source gives. At most 500. */
export const SeriesList = z.object({
  name: z.string().min(1).max(500),
  /** The source's ID for the series, such as `wikidata:Q8337`. */
  id: ItemId.optional(),
  /** A page about the series on the source's own site. */
  link: Url.optional(),
  volumes: z.array(SeriesListVolume).max(500),
});
export type SeriesList = z.infer<typeof SeriesList>;

/**
 * Since revision 11: the answer to `GET /series/{type}/{name}/{extra}.json`, with the extras
 * `author`, `language` (the listener's, for the titles) and `work` (an ID of a book in the series,
 * such as `ol:OL82563W`). `series` is `null` when the add-on doesn't know it. The app asks when a
 * series page opens and keeps the answer for weeks, so a long `cacheMaxAge` suits it.
 */
export const SeriesResponse = z.object({
  series: SeriesList.nullable(),
  cacheMaxAge: CacheMaxAge,
});
export type SeriesResponse = z.infer<typeof SeriesResponse>;

/**
 * Since revision 7, for add-ons with the `signin` resource: the answer to `signin/…/start.json`.
 * The app shows `code` and a button that opens `url`, where the listener enters or approves the
 * code, then asks `signin/…/check.json` every `interval` seconds until `expiresAt`.
 */
export const SigninStart = z.object({
  code: z.string().min(1).max(64),
  /** An https page the listener opens, on this device or another. */
  url: Url.refine((value) => value.startsWith('https://'), 'An https address'),
  /** Unix time in milliseconds; the app stops asking then. At most an hour away. */
  expiresAt: z.number().int().nonnegative().optional(),
  /** Seconds between checks, 2 to 30; 5 when absent. */
  interval: z.number().int().min(2).max(30).optional(),
  /** Handed back to each check as `args.signin.state`, such as the sign-in's ID on the website. */
  state: z.string().max(4096).optional(),
});
export type SigninStart = z.infer<typeof SigninStart>;

/**
 * Since revision 7: the answer to `signin/…/check.json`. Without `settings` the listener hasn't
 * finished yet; with them, the app puts these values into the form, by field key, and stops
 * asking. The `signin` field's value is what the add-on keeps, such as a token.
 */
export const SigninResult = z.object({
  settings: z.record(z.string(), z.string().max(4096)).optional(),
});
export type SigninResult = z.infer<typeof SigninResult>;

/**
 * Since revision 11, for add-ons inside the app with the `settings` resource: the answer to
 * `settings/…/options.json`, the options of its `choice` fields by key, such as the libraries a
 * server has. The handler gets the form's values so far as `args.settings`, and may reach the
 * hosts they grant. The app asks after the sign-in of an add-on that comes with it, when the
 * setup form of an add-on set up with settings opens with saved values, and when the listener asks
 * for the list again. Keys of other fields are ignored, and a field's own `options`
 * in the manifest come first.
 */
export const SettingsOptions = z.object({
  options: z.record(z.string(), z.array(ChoiceOption).max(200)),
});
export type SettingsOptions = z.infer<typeof SettingsOptions>;

/**
 * One picture of an item. The app picks the best square cover itself and draws any badges from the
 * item's `badges`.
 */
export const ArtworkImage = z.object({
  url: Url,
  /** `cover` is the item's cover; others, such as `banner`, are kept for later and ignored. */
  kind: z.string().min(1).default('cover'),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type ArtworkImage = z.infer<typeof ArtworkImage>;

/** Since revision 3: `GET /artwork/{type}/{id}.json`, pictures for an item the add-on knows. */
export const ArtworkResponse = z.object({
  artwork: z.array(ArtworkImage),
  cacheMaxAge: CacheMaxAge,
});
export type ArtworkResponse = z.infer<typeof ArtworkResponse>;

/** What was played. Never a source, stream or file URL. */
export const ScrobbleItem = z.object({
  type: ContentType,
  /** The item's ID; missing for the listener's own files. */
  id: ItemId.optional(),
  /** The same work under other prefixes, such as `{ isbn: '9780141036144' }`. */
  externalIds: z.record(z.string(), z.string()).optional(),
  name: z.string().min(1),
  author: z.string().optional(),
  durationMs: Duration.optional(),
  /** For episodes: the podcast's RSS feed and the episode's `guid`. */
  podcast: z
    .object({ feed: Url.optional(), guid: z.string().optional(), title: z.string().optional() })
    .optional(),
  episodeGuid: z.string().optional(),
});
export type ScrobbleItem = z.infer<typeof ScrobbleItem>;

export const ScrobbleEvent = z.object({
  /** Unique per event; the same event may be sent again after a failure, so ignore repeats. */
  eventId: z.string().min(8).max(128),
  event: ScrobbleEventName,
  /** When it happened, as Unix time in milliseconds; offline listening arrives later. */
  at: z.number().int().nonnegative(),
  item: ScrobbleItem,
  /** Where the listener was on the whole-item timeline. */
  positionMs: Duration.optional(),
  /**
   * Where this listening session started, for `progress`, `pause` and `finish`. Since revision
   * 10 also on a `finish` the Android app hears with the app closed; a `finish` from “Mark as
   * finished” ends no session and has none.
   */
  sessionStartMs: Duration.optional(),
  /**
   * Since revision 9, on `start`: the listener carries on with a book begun before, rather than
   * starting it. A tracker that moves books to “Currently reading” can leave these alone, so
   * listening again to the end of a finished book doesn't move it back. Since revision 10 the app
   * sends it only to an add-on it told about the book before; an add-on that never heard of the
   * book gets a plain `start`, so a book begun before it was set up still reaches it.
   */
  resumed: z.boolean().optional(),
  /**
   * For `rate`: 0.5 to 5 stars in steps of 0.5. Since revision 10 the app sends `rate` when the
   * listener rates a book on its page; a `rate` without `rating` means they took the rating back.
   */
  rating: z.number().min(0.5).max(5).multipleOf(0.5).optional(),
});
export type ScrobbleEvent = z.infer<typeof ScrobbleEvent>;

/** The body of `POST /scrobble`: oldest event first. */
export const ScrobbleRequest = z.object({ events: z.array(ScrobbleEvent).min(1).max(100) });
export type ScrobbleRequest = z.infer<typeof ScrobbleRequest>;

export const HEALTH_STATUSES = ['ok', 'degraded', 'down'] as const;
export const HealthStatus = z.enum(HEALTH_STATUSES);
export type HealthStatus = z.infer<typeof HealthStatus>;

/**
 * The body of `GET /health`. `degraded` means it answers but something it relies on is slow or
 * failing; `message` is shown to the listener, so keep it short and free of secrets.
 */
export const HealthResponse = z.object({
  status: HealthStatus,
  message: z.string().max(300).optional(),
  cacheMaxAge: CacheMaxAge,
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** The revision a manifest is written for. */
export function protocolVersionOf(manifest: Manifest): number {
  return manifest.protocolVersion ?? 1;
}

/** Whether the app sends this add-on `PROTOCOL_HEADER` (revision 15 and later). */
export function sendsAppProtocol(manifest: Manifest): boolean {
  return protocolVersionOf(manifest) >= PROTOCOL_HEADER_SINCE;
}

/** Whether an app at `appRevision` is too old for this add-on's `minProtocolVersion`. */
export function needsNewerApp(manifest: Manifest, appRevision: number): boolean {
  return (manifest.minProtocolVersion ?? 0) > appRevision;
}

/** Whether the add-on has a `/configure` page, in either spelling. */
export function isConfigurable(manifest: Manifest): boolean {
  return (
    manifest.behaviorHints?.configurable === true ||
    manifest.behaviorHints?.configurationRequired === true ||
    manifest.configurable === true
  );
}

/** Whether the add-on must be configured before it is installed. */
export function needsConfiguration(manifest: Manifest): boolean {
  return manifest.behaviorHints?.configurationRequired === true;
}

/** Whether the add-on answers `GET /health`. */
export function offersHealth(manifest: Manifest): boolean {
  return manifest.behaviorHints?.health === true;
}

/** Whether a stream has parts rather than one URL. */
export function hasParts(stream: Stream): stream is z.infer<typeof MultiPartStream> {
  return 'parts' in stream;
}

/** The `idPrefixes` an add-on declares for a resource, or `null` when it takes any ID. */
export function prefixesFor(manifest: Manifest, resource: ResourceName): string[] | null {
  for (const definition of manifest.resources) {
    if (typeof definition === 'string') {
      if (definition === resource) return manifest.idPrefixes ?? null;
    } else if (definition.name === resource) {
      return definition.idPrefixes ?? manifest.idPrefixes ?? null;
    }
  }
  return [];
}

/**
 * Whether the add-on wants scrobbles for this type. An `idPrefixes` on the `scrobble` entry itself
 * narrows it to those IDs; the manifest's own prefixes are for `meta` and `stream`. With `event`,
 * also whether it takes that event (revision 10 `events`).
 */
export function wantsScrobble(
  manifest: Manifest,
  type: ContentType,
  id?: string,
  event?: ScrobbleEventName,
): boolean {
  const definition = manifest.resources.find(
    (r) => (typeof r === 'string' ? r : r.name) === 'scrobble',
  );
  if (!definition) return false;
  if (typeof definition === 'string') return manifest.types.includes(type);
  if (!(definition.types ?? manifest.types).includes(type)) return false;
  if (event !== undefined && definition.events && !definition.events.includes(event)) return false;
  const prefixes = definition.idPrefixes;
  return !prefixes || (id !== undefined && prefixes.some((prefix) => id.startsWith(prefix)));
}

/** Whether the add-on answers `resource` for this type and ID. */
export function supports(
  manifest: Manifest,
  resource: ResourceName,
  type: ContentType,
  id: string,
): boolean {
  const definition = manifest.resources.find(
    (r) => (typeof r === 'string' ? r : r.name) === resource,
  );
  if (!definition) return false;
  const types =
    typeof definition === 'string' ? manifest.types : (definition.types ?? manifest.types);
  if (!types.includes(type)) return false;
  const prefixes = prefixesFor(manifest, resource);
  return prefixes === null || prefixes.some((prefix) => id.startsWith(prefix));
}

/** Whether the add-on lists a library the app can scan like a server (revision 5). */
export function offersLibrary(manifest: Manifest): boolean {
  return manifest.sandbox !== undefined && resourceNames(manifest.resources).includes('library');
}

/**
 * Whether the add-on is set up with its settings under Settings → Library and sources → Add-ons, its settings reaching
 * every call (revision 9): inside the app, with `settings`, no `library`. A library add-on's
 * settings belong to each server instead.
 */
export function setUpWithSettings(manifest: Manifest): boolean {
  return (
    manifest.sandbox !== undefined &&
    (manifest.settings ?? []).length > 0 &&
    !resourceNames(manifest.resources).includes('library')
  );
}

/**
 * Whether the add-on is a scrobbler inside the app that is set up with its settings (revision 8):
 * `scrobble` and `settings`, no `library`.
 */
export function scrobblesWithSettings(manifest: Manifest): boolean {
  const names = resourceNames(manifest.resources);
  return (
    manifest.sandbox !== undefined &&
    (manifest.settings ?? []).length > 0 &&
    names.includes('scrobble') &&
    !names.includes('library')
  );
}

/** Whether the add-on keeps the listener's places with its library's source (revision 6). */
export function offersPlaces(manifest: Manifest): boolean {
  return offersLibrary(manifest) && resourceNames(manifest.resources).includes('place');
}

/** Whether the add-on is asked where its library's files are before a book streams (revision 11). */
export function offersLocate(manifest: Manifest): boolean {
  return offersLibrary(manifest) && resourceNames(manifest.resources).includes('locate');
}

/**
 * Whether the add-on lists whole series for this type (revision 11). Series are asked by name, so
 * `idPrefixes` don't narrow it.
 */
export function offersSeries(manifest: Manifest, type: ContentType = 'audiobook'): boolean {
  const definition = manifest.resources.find(
    (r) => (typeof r === 'string' ? r : r.name) === 'series',
  );
  if (!definition) return false;
  const types =
    typeof definition === 'string' ? manifest.types : (definition.types ?? manifest.types);
  return types.includes(type);
}

/** The values of an add-on's settings form, by field key. */
export type Settings = Record<string, string>;

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

/**
 * Checks what the listener typed into an add-on's settings form. Text and addresses are trimmed,
 * passwords kept as typed, an optional field left empty is `''`, and keys the form doesn't have
 * are dropped. Returns the values or the first problem, in words for the listener.
 */
export function readSettings(
  fields: SettingField[],
  input: Record<string, string | undefined>,
): { settings: Settings } | { error: string } {
  const settings: Settings = {};
  for (const field of fields) {
    const raw = input[field.key] ?? '';
    const sealed = field.type === 'password' || field.type === 'signin';
    const value = sealed ? raw : raw.trim();
    // A choice may hold up to 200 values of 200 characters, one per line.
    const most = sealed ? 4096 : field.type === 'choice' ? 200 * 201 : 2048;
    if (value.length > most) {
      return { error: `${field.label} is too long.` };
    }
    if (field.required && value === '') {
      return {
        error:
          field.type === 'signin' ? `${field.label}: sign in first.` : `${field.label} is needed.`,
      };
    }
    if (field.type === 'url' && value !== '' && !isHttpUrl(value)) {
      return { error: `${field.label}: an http:// or https:// address, without a login in it.` };
    }
    if (field.type === 'choice') {
      const picked = [...new Set(choiceValues(value))];
      if (picked.length > 1 && field.multiple !== true) {
        return { error: `${field.label}: pick one.` };
      }
      // Options from the `settings` resource can change on the server, so only the manifest's own
      // options are a fixed list to check against.
      const known = field.options?.map((o) => o.value);
      if (known && picked.some((v) => !known.includes(v))) {
        return { error: `${field.label}: pick from the list.` };
      }
      settings[field.key] = picked.join('\n');
      continue;
    }
    settings[field.key] = value;
  }
  return { settings };
}

/** The values picked in a `choice` field (revision 11): one per line, without empty lines. */
export function choiceValues(value: string | undefined): string[] {
  return (value ?? '')
    .split('\n')
    .map((v) => v.trim())
    .filter(Boolean);
}

/**
 * Whether the app asks the add-on for its `choice` fields' options (revision 11): inside the app,
 * with the `settings` resource and a choice field.
 */
export function offersSettingOptions(manifest: Manifest): boolean {
  return (
    manifest.sandbox !== undefined &&
    resourceNames(manifest.resources).includes('settings') &&
    (manifest.settings ?? []).some((f) => f.type === 'choice')
  );
}

/**
 * Each `choice` field's options: its own from the manifest, else those the `settings` resource
 * gave. A choice field with neither gets an empty list.
 */
export function choiceOptions(
  fields: SettingField[],
  loaded: SettingsOptions['options'] = {},
): Record<string, ChoiceOption[]> {
  const options: Record<string, ChoiceOption[]> = {};
  for (const field of fields) {
    if (field.type !== 'choice') continue;
    const given = field.options ?? loaded[field.key] ?? [];
    // A value listed twice would pick both at once.
    const seen = new Set<string>();
    options[field.key] = given.filter((o) => !seen.has(o.value) && seen.add(o.value));
  }
  return options;
}

/**
 * The hosts the listener's settings let an add-on reach: those of `url` fields marked `host`,
 * always with their port, such as `192.168.1.20:8080` or `nas.local:443`.
 */
export function settingHosts(fields: SettingField[], settings: Settings): string[] {
  const hosts = new Set<string>();
  for (const field of fields) {
    if (field.type !== 'url' || field.host !== true) continue;
    const value = settings[field.key] ?? '';
    if (!isHttpUrl(value)) continue;
    // Always with the port, so `http://nas.local/` opens port 80 only, not the NAS's admin page.
    const url = new URL(value);
    const port = url.port || (url.protocol === 'https:' ? '443' : '80');
    hosts.add(`${url.hostname.toLowerCase()}:${port}`);
  }
  return [...hosts];
}

/** Whether the add-on signs the listener in through a website (revision 7). */
export function offersSignin(manifest: Manifest): boolean {
  return (
    manifest.sandbox !== undefined &&
    resourceNames(manifest.resources).includes('signin') &&
    (manifest.settings ?? []).some((f) => f.type === 'signin')
  );
}

/**
 * The form's values after a sign-in: those the add-on's `SigninResult` gave, for the form's own
 * fields only. With `sealedOnly`, such as when the listener logs in again to a server already
 * added, only the `signin` and password fields change. Address fields that grant a host are filled
 * only with `hosts`, which the app gives the add-ons that come with it: any other add-on could
 * otherwise pick its own hosts, which the listener never typed.
 */
export function applySignin(
  fields: SettingField[],
  current: Settings,
  result: SigninResult,
  options: { sealedOnly?: boolean; hosts?: boolean } = {},
): Settings {
  const next: Settings = { ...current };
  for (const field of fields) {
    const value = result.settings?.[field.key];
    if (value === undefined) continue;
    const sealed = field.type === 'signin' || field.type === 'password';
    if (options.sealedOnly === true && !sealed) continue;
    if (field.host === true && options.hosts !== true) continue;
    next[field.key] = value;
  }
  return next;
}
