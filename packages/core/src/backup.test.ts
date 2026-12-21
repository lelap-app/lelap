import type { Meta, Stream } from '@lelap/sdk';
import { describe, expect, it } from 'vitest';

import { createTestDb } from '../test/db';
import { seedBook } from '../test/seed';
import { addStreamedBook } from './addons/streamed';
import { exportLibrary, importLibrary, parseBackup } from './backup';
import { applyWaiting, IMPORT_WAIT_MS, waitingCount } from './importWaiting';
import { getBook } from './library/queries';
import { createPlaylist, getTags, listPlaylists, setTags } from './organise';
import { DEFAULT_PROFILE_ID as ME } from './profiles';
import { resumePoint, saveProgress } from './progress';
import { bookIdForKey } from './sync/keys';

let n = 0;
const newId = () => `b-${++n}`;

const meta: Meta = { id: 'librivox:garden', type: 'audiobook', name: 'The Secret Garden' };
const stream: Stream = {
  sourceKey: 'librivox:garden:64kb',
  name: 'LibriVox',
  parts: [1, 2].map((i) => ({
    url: `https://audio.example/g${i}.mp3`,
    title: `Chapter ${i}`,
    durationMs: 60_000,
  })),
};

describe('export and import', () => {
  it('moves a library to another device and merges by newest change', () => {
    const phone = createTestDb();
    const bookId = addStreamedBook(phone, {
      addonUrl: 'https://addon.example/manifest.json',
      meta,
      stream,
      now: 10,
      newId,
    });
    saveProgress(
      phone,
      ME,
      { bookId, fileLocation: 'stream:librivox:garden:64kb:1', filePositionMs: 5_000, savedAt: 20 },
      'app',
    );
    setTags(phone, ME, bookId, ['sleep'], 21);
    createPlaylist(phone, ME, newId, { name: 'Bedtime', rule: null }, 22);

    const text = JSON.stringify(exportLibrary(phone, 100));
    const laptop = createTestDb();
    const result = importLibrary(laptop, parseBackup(text), 200, newId);
    expect(result.changes).toBeGreaterThan(0);

    const there = bookIdForKey(laptop, 'addon:audiobook:librivox:garden') ?? '';
    expect(getBook(laptop, ME, there)?.book.title).toBe('The Secret Garden');
    expect(getTags(laptop, ME, there)).toEqual(['sleep']);
    expect(listPlaylists(laptop, ME).map((p) => p.name)).toEqual(['Bedtime']);

    // Importing the same file again changes nothing that is newer here.
    setTags(laptop, ME, there, ['classic'], 300);
    importLibrary(laptop, parseBackup(text), 400, newId);
    expect(getTags(laptop, ME, there)).toEqual(['classic']);
  });

  it('refuses files that are not exports', () => {
    expect(() => parseBackup('nope')).toThrow('not a Lelap export');
    expect(() => parseBackup('{"format":"other"}')).toThrow('not a Lelap export');
  });
});

describe('an import before the server is added', () => {
  const location = 'server:abc/Rivers';
  const file = { location: 'server:abc/Rivers/01.mp3', durationMs: 600_000 };

  it('keeps the changes for its books, and applies them once a scan brings the books', () => {
    const phone = createTestDb();
    const there = seedBook(phone, location, [file]);
    saveProgress(
      phone,
      ME,
      { bookId: there, fileLocation: file.location, filePositionMs: 123_000, savedAt: 20 },
      'app',
    );
    setTags(phone, ME, there, ['night'], 21);
    const text = JSON.stringify(exportLibrary(phone, 100));

    const fresh = createTestDb();
    const result = importLibrary(fresh, parseBackup(text), 200, newId);
    // The place, its library entry and the tags.
    expect(result.waiting).toBe(3);
    expect(waitingCount(fresh)).toBe(3);

    // Nothing to place before the books are here.
    expect(applyWaiting(fresh, 300, newId)).toBe(0);

    const scanned = seedBook(fresh, location, [file]);
    expect(applyWaiting(fresh, 400, newId)).toBe(3);
    expect(getTags(fresh, ME, scanned)).toEqual(['night']);
    expect(resumePoint(fresh, ME, scanned)?.positionMs).toBe(123_000);
    expect(waitingCount(fresh)).toBe(0);
  });

  it('lets them go after their time, and keeps only the newest per row', () => {
    const phone = createTestDb();
    const there = seedBook(phone, location, [file]);
    setTags(phone, ME, there, ['old'], 21);
    const older = JSON.stringify(exportLibrary(phone, 100));
    setTags(phone, ME, there, ['new'], 31);
    const newer = JSON.stringify(exportLibrary(phone, 110));

    const fresh = createTestDb();
    importLibrary(fresh, parseBackup(newer), 200, newId);
    importLibrary(fresh, parseBackup(older), 210, newId);
    expect(waitingCount(fresh)).toBe(1);
    const scanned = seedBook(fresh, location, [file]);
    applyWaiting(fresh, 300, newId);
    expect(getTags(fresh, ME, scanned)).toEqual(['new']);

    const late = createTestDb();
    importLibrary(late, parseBackup(newer), 200, newId);
    expect(applyWaiting(late, 200 + IMPORT_WAIT_MS + 1, newId)).toBe(0);
    expect(waitingCount(late)).toBe(0);
  });
});
