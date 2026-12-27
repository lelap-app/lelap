// The address the web app reads an audio file from.

/**
 * `https://www.archive.org/download/…`, as LibriVox's podcast feeds write it, redirects to
 * archive.org without a CORS header, so a browser may play the file but not read it: no sound
 * effects, no skip silence, no download. archive.org itself allows it for the same path, but only
 * for these kinds of file (checked 2026-12-27; not M4B, M4A or Opus). The others stay where they
 * are: the player asks each host once, so they would be taken for readable and not play. Only for
 * the request: what is stored and synced keeps the feed's address.
 */
export const webAudioUrl = (url: string): string =>
  url.replace(
    /^https:\/\/www\.archive\.org(?=\/download\/[^?#]*\.(?:mp3|ogg|flac|wav)(?:[?#]|$))/i,
    'https://archive.org',
  );
