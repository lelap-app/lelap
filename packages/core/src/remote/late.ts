// Places that reach a server long after the listener was there, such as after flight mode (M123).

// Two moments this close are one: a start reaches the server up to this long after it, and the end
// of a book is dated just before its last place.
const SAME_MOMENT_MS = 30_000;

/**
 * Whether what a server noted at `theirs` came after the listener's place at `at`, which reaches it
 * late. `answer` is the response it came with: its Date header tells when the server's clock
 * runs ahead (a browser hides the header). One that runs behind is not corrected: the time may be
 * one Lelap wrote with the phone's own clock, which would then look newer than the place.
 */
export function notedSince(answer: Response, theirs: number, at: number, now: number): boolean {
  const ahead = Date.parse(answer.headers.get('date') ?? '') - now;
  return theirs - (ahead > 0 ? ahead : 0) > at + SAME_MOMENT_MS;
}
