# Lelap add-on that runs inside the app

`home-shelf.js` is a complete add-on that runs in the app's sandbox instead of on a server
(protocol revision 3, [M38](../../docs/milestones/m38.md)). It reads a `books.json` from a server on
your own network and offers those books, with their files, as one catalog, meta and streams. The
app lets it reach only the hosts its manifest lists in `sandbox.hosts`, through `lelap.fetch`.

| File            | What                                                                       |
| --------------- | -------------------------------------------------------------------------- |
| `home-shelf.js` | The add-on: `addon({ manifest, catalog, meta, stream })`, plain JavaScript |

`books.json` is a list of books, each with an `id`, `title`, `author`, `cover` and `parts`
(`url`, `title`, `durationMs`); the comment at the top of the file shows one.

## Try it

1. Change `BASE` and `sandbox.hosts` to your server.
2. Serve the file and your `books.json`, and in Lelap go to Settings → Library and sources →
   Add-ons and paste the address of `home-shelf.js`.
3. The Home shelf catalog lists your books, and they play from your server.

It has no automated test; M38's open checks run it on a phone. The protocol's docs for in-app
add-ons are on the site (`apps/site/src/pages/docs/protocol.astro`).
