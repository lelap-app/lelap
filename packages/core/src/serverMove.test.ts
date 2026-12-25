// Where a paused player goes after its server brought a newer place.
import { describe, expect, it } from 'vitest';

import { createTestDb } from '../test/db';
import { seedBook } from '../test/seed';
import { DEFAULT_PROFILE_ID as ME } from './profiles';
import { saveProgress, serverMove } from './progress';

describe('serverMove', () => {
  it('moves a paused player to a server’s newer place, and never back from a newer one', () => {
    const db = createTestDb();
    const bookId = seedBook(db, 'Long', [
      { location: 'x', durationMs: 60_000 },
      { location: 'y', durationMs: 60_000 },
    ]);
    const here = { bookId, fileLocation: 'x', positionMs: 20_000, movedAt: 100 };
    expect(serverMove(db, ME, here)).toBeNull();
    saveProgress(db, ME, { bookId, fileLocation: 'y', filePositionMs: 30_000, savedAt: 200 });
    expect(serverMove(db, ME, here)).toEqual({ index: 1, location: 'y', positionMs: 30_000 });
    // Scrubbed in Lelap after that: its own place is the newer one.
    expect(serverMove(db, ME, { ...here, movedAt: 201 })).toBeNull();
    // The same place, reported a moment before the player settled.
    expect(serverMove(db, ME, { ...here, fileLocation: 'y', positionMs: 31_700 })).toBeNull();
  });

  it('leaves a paused player where it is when the server’s place is the end', () => {
    const db = createTestDb();
    const bookId = seedBook(db, 'Long', [{ location: 'x', durationMs: 60_000 }]);
    const here = { bookId, fileLocation: 'x', positionMs: 20_000, movedAt: 100 };
    saveProgress(db, ME, { bookId, fileLocation: 'x', filePositionMs: 60_000, savedAt: 200 });
    expect(serverMove(db, ME, here)).toBeNull();
  });
});
