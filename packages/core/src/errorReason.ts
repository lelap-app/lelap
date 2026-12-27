// What an error says to the listener.

/** An error's own words, without the “fetch failed: ” Expo's fetch puts before the reason on Android. */
export function errorReason(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^fetch failed: (?=.)/, '');
}
