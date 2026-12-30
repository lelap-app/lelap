// What an error says to the listener.

/** What Android puts before a reason: Expo's fetch, a call to a module, and a shrunk class's name. */
const PREFIXES = [
  /^fetch failed: (?=.)/,
  /^Call to function '[^']*' has been rejected\.\s*(?:→|->) Caused by: (?=.)/,
  // R8 leaves names such as `qk4`, always with a digit here: a word before a colon may be a title.
  /^(?:[a-z]{1,3}\d{1,2}|(?:[a-z]\w*\.)+[A-Z]\w*(?:Exception|Error)): (?=.)/,
];

/** An error's own words, without what the platform puts before the reason on Android. */
export function errorReason(error: unknown): string {
  let message = error instanceof Error ? error.message : String(error);
  for (let before = ''; before !== message;) {
    before = message;
    for (const prefix of PREFIXES) message = message.replace(prefix, '');
  }
  return message;
}
