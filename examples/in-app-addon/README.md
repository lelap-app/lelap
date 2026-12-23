# Lelap add-on that runs inside the app

`home-shelf.js` is a complete add-on that runs in the app's sandbox instead of on a server
(protocol revision 9, [M38](../../docs/milestones/m38.md)). It reads a `books.json` from a server on
your own network and offers those books, with their files, as one catalog, meta and streams. The
listener types the server's address in a form the manifest's `settings` describe; the app lets the
add-on reach only that address, through `lelap.fetch`. On Android a home address has to be typed
like this: one named in `sandbox.hosts` is refused.

| File            | What                                                                       |
| --------------- | -------------------------------------------------------------------------- |
| `home-shelf.js` | The add-on: `addon({ manifest, catalog, meta, stream })`, plain JavaScript |

`books.json` is a list of books, each with an `id`, `title`, `author`, `cover` and `parts`
(`url`, `title`, `durationMs`); the comment at the top of the file shows one.

## Try it

1. Serve the file and your `books.json`, and in Lelap go to Settings → Library and sources →
   Add-ons and paste the address of `home-shelf.js`.
2. Type the address of the folder that holds `books.json`, such as `http://192.168.1.20:8080`.
3. The Home shelf catalog lists your books, and they play from your server.

It has no automated test; M38's open checks run it on a phone. The protocol's docs for in-app
add-ons are on the site (`apps/site/src/pages/docs/protocol.astro`).
