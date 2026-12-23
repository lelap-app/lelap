// HTTP helpers for library servers: injected `fetch`, base64 and errors.
import { utf8ToBytes } from '@noble/hashes/utils.js';

/** fetch, injected: the app passes the platform's, tests pass a fake. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 with padding; not every runtime has `btoa` for UTF-8. */
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63];
    out += B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return out;
}

// Two moments this close are one: a start reaches the server up to this long after it, and the end
// of a book is dated just before its last place.
const SAME_MOMENT_MS = 30_000;

/**
 * Whether what a server noted at `theirs` came after the listener's place at `at`, which reaches it
 * late (M123). `answer` is the response it came with: its Date header tells when the server's clock
 * runs ahead (a browser hides the header).
 */
export function notedSince(answer: Response, theirs: number, at: number, now: number): boolean {
  const ahead = Date.parse(answer.headers.get('date') ?? '') - now;
  return theirs - (ahead > 0 ? ahead : 0) > at + SAME_MOMENT_MS;
}

export const basicAuth = (username: string, password: string) =>
  `Basic ${toBase64(utf8ToBytes(`${username}:${password}`))}`;

export class RemoteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function failure(status: number, what: string): RemoteError {
  if (status === 401 || status === 403) {
    return new RemoteError(status, `The ${what} refused the login (HTTP ${status}).`);
  }
  return new RemoteError(status, `The ${what} answered HTTP ${status}.`);
}

/**
 * One request and its body within `timeoutMs`. A server that never answers would otherwise keep
 * a screen spinning until the platform gives up, and a network failure becomes a RemoteError
 * with status 0 (also what a browser reports for a CORS refusal); a timeout gets 408.
 */
export async function fetchText(
  fetcher: Fetch,
  url: string,
  init: RequestInit,
  what: string,
  timeoutMs: number,
): Promise<{ response: Response; text: string }> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetcher(url, { ...init, signal: controller.signal });
    return { response, text: await response.text() };
  } catch (error) {
    if (timedOut) {
      throw new RemoteError(
        408,
        `The ${what} did not answer within ${Math.round(timeoutMs / 1000)} s.`,
      );
    }
    throw new RemoteError(0, `No answer from the ${what} (${String(error)}).`);
  } finally {
    clearTimeout(timer);
  }
}
