// What a screen reader says at a text box: its name, and what is written in it.

/**
 * TalkBack reads an `accessibilityLabel` in place of what is written in the box, so on Android a filled box
 * has none: it says its name after the text, as a hint. An empty box keeps its label: without one, the
 * placeholder is read as if somebody had written it. So does a box that hides its text (a PIN, a password).
 * Browsers and iOS read both by themselves.
 */
export function boxSays(
  os: string,
  name: string | undefined,
  value: string | undefined,
  secret = false,
): { accessibilityLabel?: string; accessibilityHint?: string } {
  if (name === undefined) return {};
  return os === 'android' && value && !secret
    ? { accessibilityHint: name }
    : { accessibilityLabel: name };
}
