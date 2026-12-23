# @lelap/catalog

The first-party add-ons, on one Worker (`lelap-catalog`):

| Path                              | Add-on                                          | Sources                                                         |
| --------------------------------- | ----------------------------------------------- | --------------------------------------------------------------- |
| `/manifest.json`                  | Catalog (`app.lelap.catalog`)                   | Open Library; Podcast Index when configured                     |
| `/librivox/manifest.json`         | LibriVox (`app.lelap.librivox`)                 | archive.org's `librivoxaudio` collection                        |
| `/internet-archive/manifest.json` | Internet Archive (`app.lelap.internet-archive`) | archive.org beyond LibriVox: old-time radio, lectures, readings |
| `/series/manifest.json`           | Whole series (`app.lelap.series`)               | Wikidata                                                        |
| `/lepak/manifest.json`            | Lepak (`app.lelap.lepak`)                       | Podcast Index, when configured                                  |
| `/`                               | JSON listing the manifests                      |                                                                 |

- **LibriVox**: "New on LibriVox" and "Most listened" (with `genre` and `skip`), search, meta and
  streams for `librivox:` IDs, and streams for Open Library works (`ol:` IDs) found by title and
  author. Audio URLs point straight at archive.org; the Worker never touches audio.
- **Internet Archive**: “Old-time radio” (podcasts), “Lectures and talks” and “Readings and
  poetry” (audiobooks), each most downloaded first with `skip`, and a search for each type. Meta
  for `ia:` IDs; streams for audiobooks, one MP3 per recording (archive.org's 64 kb copy when
  there is one). A radio series is a podcast: its meta points at
  `/internet-archive/feed/{identifier}.xml`, an RSS feed of the item's files that the app
  subscribes to. Episodes are dated by the broadcast date in their file names (`49-06-10`) when
  every file has one. Not installed by default; listeners add it by its manifest URL.
- **Catalog**: Open Library search and meta for `ol:` IDs. With both Podcast Index secrets set it
  also lists trending podcasts, podcast search and meta for `podcast:` IDs with episodes; without
  them those catalogs are left out of the manifest.
- **Lepak** (M131): free podcasts in Malay and Indonesian, and from Singapore, by language. Rows
  Cerita (Fiction, Drama, Stories), Sembang (Society, Culture, Comedy, Leisure), Sejarah (History)
  and Singapura (feeds that say `en-SG`, `zh-SG`, `ms-SG` or `ta-SG`), each trending first and
  filled from recent feeds, cached for a day (5 minutes when part of it failed); a search kept to the same languages by each feed's
  own `language`; meta for `podcast:` IDs. Only served with both Podcast Index secrets set. Offered
  under Lelap's own add-ons, not installed by default.
- **Whole series** (M127): the `series` resource of protocol revision 11, every book of a series
  in reading order. It finds the series on Wikidata by name (`wbsearchentities`), then reads its
  written works with four small SPARQL queries: ordinal, first release, original language, titles
  and authors' names. The series counts when one of its books is by the asked author, or when an
  Open Library work (`work=ol:…`) is part of it. Answers are cached for a week; the request names
  the series, its author and the listener's language, nothing else. An add-on of its own because
  apps before revision 11 refuse a manifest that lists a resource they don't know.

## What the Internet Archive add-on serves

Only items that are free to share, checked on every search result, meta, stream and feed
([`rights.ts`](src/internet-archive/rights.ts), tested in `internet-archive.test.ts`):

1. `licenseurl` is a Creative Commons public-domain tool (Public Domain Mark, CC0, the old Public
   Domain Dedication) or one of the six Creative Commons licences, any version or port; or
2. `possible-copyright-status` is `NOT_IN_COPYRIGHT`; or
3. the item is in a collection that only holds public-domain recordings by its own rules
   (`librivoxaudio`).

Everything else is skipped: no licence, another licence, sampling licences, lending-library items
(`access-restricted-item`). Searches also ask archive.org for the same rule, so pages aren't mostly
thrown away. LibriVox recordings are left out of its catalogs, since the LibriVox add-on has them.
Files archive.org keeps private are left out too. Audio, covers and downloads link straight to
archive.org. The rule trusts archive.org's rights fields as the uploader or archive.org set them;
it does not judge whether a recording really is out of copyright.

Upstream JSON goes through the Cache API (6 h for catalogs, 1 day for meta and streams). Requests
upstream carry `User-Agent: Lelap/1 (+<SOURCE_URL>)`, with `SOURCE_URL` set in `cloudflare.config.ts`.

```sh
cp .dev.vars.example .dev.vars   # optional: Podcast Index keys for local runs
pnpm --filter @lelap/catalog dev   # cf dev on http://localhost:8787
pnpm --filter @lelap/catalog test  # Vitest against recorded fixtures in test/fixtures
```

## Secrets

Both are optional. Get free keys at [api.podcastindex.org](https://api.podcastindex.org), then:

```sh
cd services/catalog
read -rs VALUE && pnpm exec cf workers secrets update PODCASTINDEX_KEY --worker lelap-catalog --type secret_text --text "$VALUE"
read -rs VALUE && pnpm exec cf workers secrets update PODCASTINDEX_SECRET --worker lelap-catalog --type secret_text --text "$VALUE"
```

## Deploy

`.github/workflows/services.yml` tests and deploys on pushes to `main` that touch
`services/catalog`, `packages/sdk` or the lockfile, in the `web` environment. It needs:

- the `CLOUDFLARE_WORKERS_API_TOKEN` secret: a token from the **Edit Cloudflare Workers** template,
  limited to the account and the zone, separate from the Pages token;
- the `CLOUDFLARE_ACCOUNT_ID` variable;
- the `CATALOG_DOMAIN` variable in the `web` environment (`catalog.lelap.app` for lelap.app).
  `cloudflare.config.ts` reads it while building and attaches it as the custom domain, with its
  DNS record; the Worker then answers there only. Leave it unset to use the `workers.dev` URL.

The config holds no host, so forks and self-hosters deploy to their own domain. To deploy by hand:
`CATALOG_DOMAIN=catalog.<domain> pnpm --filter @lelap/catalog run deploy` (`run` matters:
`pnpm deploy` is a pnpm command). From scratch, with `cf`: [Deploying to
Cloudflare](../README.md#deploying-to-cloudflare).
