// The addresses the web app reads audio and covers from, and what it asks an audio host once.

const onArchiveOrg = (url: string, kinds: string): string =>
  url.replace(
    new RegExp(
      String.raw`^https://www\.archive\.org(?=/download/[^?#]*\.(?:${kinds})(?:[?#]|$))`,
      'i',
    ),
    'https://archive.org',
  );

/**
 * `https://www.archive.org/download/…`, as LibriVox's podcast feeds write it, redirects to
 * archive.org without a CORS header, so a browser may play the file but not read it: no sound
 * effects, no skip silence, no download. archive.org itself allows it for the same path, but only
 * for these kinds of file (checked 2026-12-31; not M4B, M4A or Opus), so the others stay where
 * they are. Only for the request: what is stored and synced keeps the feed's address.
 */
export const webAudioUrl = (url: string): string => onArchiveOrg(url, 'mp3|ogg|flac|wav');

/** The same for a cover the web app saves with a download: LibriVox's feeds name it there too. */
export const webCoverUrl = (url: string): string => onArchiveOrg(url, 'jpe?g|png');

/**
 * What one answer to “may Web Audio read this file?” holds for: the host and the kind of file.
 * archive.org allows its MP3s and not its M4Bs, so the answer for one says nothing of the other.
 */
export function corsKey(url: URL): string {
  const kind = /\.([a-z0-9]{1,5})$/i.exec(url.pathname)?.[1] ?? '';
  return `${url.origin} ${kind.toLowerCase()}`;
}
