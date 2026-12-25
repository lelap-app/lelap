// Whether a finished item is being heard again, so Play resumes it rather than starts it over.

/** A place this close to the end of an item heard again counts as its end. */
const END_MARGIN_MS = 30_000;

/**
 * The player saves the place an item ended at a moment after it logged the finish, and a feed's
 * length can be minutes past the real end: a place this soon after the finish is that end.
 */
export const FINISH_SETTLE_MS = 10_000;

/**
 * A finished item heard again, part way: played after it was finished, with its place short of the
 * end. It stays finished (marked finished wins), and Play goes on from there; any other finished
 * item starts over. The length is 0 until every part of an add-on's book has been measured.
 */
export const heardAgain = (item: {
  finishedAt: number | null;
  lastPlayedAt: number | null;
  bookPositionMs: number;
  durationMs: number;
}): boolean =>
  item.finishedAt !== null &&
  item.lastPlayedAt !== null &&
  item.lastPlayedAt > item.finishedAt + FINISH_SETTLE_MS &&
  item.bookPositionMs > 0 &&
  (item.durationMs <= 0 || item.bookPositionMs < item.durationMs - END_MARGIN_MS);
