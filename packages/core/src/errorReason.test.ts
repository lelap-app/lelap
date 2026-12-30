// What an error says to the listener, without the platform's prefix.
import { describe, expect, it } from 'vitest';

import { errorReason } from './errorReason';

describe('errorReason', () => {
  it('drops the prefix Expo’s fetch puts before the reason', () => {
    const reason =
      '192.168.1.20 needs https. Lelap uses plain http only for servers you add on your home network.';
    expect(errorReason(new Error(`fetch failed: ${reason}`))).toBe(reason);
  });

  it('drops the names Android puts before the reason, also several in a row', () => {
    const reason = '10.0.0.5 needs https.';
    expect(errorReason(new Error(`fetch failed: qk4: ${reason}`))).toBe(reason);
    expect(errorReason(new Error(`java.io.IOException: ${reason}`))).toBe(reason);
    expect(
      errorReason(
        new Error(
          `Call to function 'LelapAudio.load' has been rejected.\n→ Caused by: b14: ${reason}`,
        ),
      ),
    ).toBe(reason);
    expect(errorReason(new Error('Emma: not found'))).toBe('Emma: not found');
  });

  it('keeps the rest as it is, also when nothing follows the prefix', () => {
    expect(errorReason(new Error('The feed answered HTTP 404.'))).toBe(
      'The feed answered HTTP 404.',
    );
    expect(errorReason(new Error('Could not add it: fetch failed: x'))).toBe(
      'Could not add it: fetch failed: x',
    );
    expect(errorReason(new Error('fetch failed: '))).toBe('fetch failed: ');
    expect(errorReason('offline')).toBe('offline');
  });
});
