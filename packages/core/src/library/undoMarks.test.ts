import { beforeEach, describe, expect, it } from 'vitest';

import { createTestDb } from '../../test/db';
import { seedBook } from '../../test/seed';
import type { Db } from '../db';
import { DEFAULT_PROFILE_ID as ME } from '../profiles';
import { markNotStarted, resumePoint, saveProgress } from '../progress';
import { listeningStatus } from './byProgress';
import {
  listFolderEpisodes,
  setEpisodesPlayed,
  showAsPodcast,
  startEpisode,
} from './folderPodcast';
import { getBook, setAbandoned, setFinished } from './queries';
import { marksBefore, undoMarks } from './undoMarks';

const MIN = 60_000;

describe('undoMarks', () => {
  let db: Db;
  let id: string;
  const book = () => {
    const found = getBook(db, ME, id)?.book;
    if (!found) throw new Error('no book');
    return found;
  };
  const listen = (file: string, minutes: number, savedAt: number) =>
    saveProgress(db, ME, {
      bookId: id,
      fileLocation: file,
      filePositionMs: minutes * MIN,
      savedAt,
    });

  beforeEach(() => {
    db = createTestDb();
    id = seedBook(db, 'b', [
      { location: 'b/1.mp3', durationMs: 60 * MIN },
      { location: 'b/2.mp3', durationMs: 60 * MIN },
    ]);
  });

  it('takes back finished, with the place as it was', () => {
    listen('b/2.mp3', 10, 100);
    const was = book();
    const before = marksBefore(db, ME, id);
    setFinished(db, ME, id, true, 200);
    undoMarks(db, ME, before, 201);
    expect(book()).toEqual(was);
  });

  it('takes back not started: the place and the group return', () => {
    listen('b/2.mp3', 10, 100);
    const before = marksBefore(db, ME, id);
    markNotStarted(db, ME, id, 200);
    expect(listeningStatus(book())).toBe('notStarted');
    undoMarks(db, ME, before, 201);
    expect(listeningStatus(book())).toBe('inProgress');
    expect(resumePoint(db, ME, id)).toMatchObject({ location: 'b/2.mp3', positionMs: 10 * MIN });
  });

  it('takes back did not finish, and a mark on a book never opened', () => {
    const before = marksBefore(db, ME, id);
    setAbandoned(db, ME, id, true, 200);
    undoMarks(db, ME, before, 201);
    expect(listeningStatus(book())).toBe('notStarted');
  });

  it('keeps what was heard after the mark', () => {
    listen('b/1.mp3', 10, 100);
    const before = marksBefore(db, ME, id);
    setFinished(db, ME, id, true, 200);
    listen('b/1.mp3', 11, 300);
    undoMarks(db, ME, before, 301);
    expect(book()).toMatchObject({
      finishedAt: null,
      lastPlayedAt: 300,
      bookPositionMs: 11 * MIN,
    });
  });

  it('puts back the marks of a book shown as a podcast', () => {
    showAsPodcast(db, ME, id, 50);
    setEpisodesPlayed(db, ME, id, ['b/1.mp3'], true, 60);
    const status = () => listFolderEpisodes(db, ME, id).map((e) => e.status);
    const was = status();
    const before = marksBefore(db, ME, id);
    setFinished(db, ME, id, true, 200);
    expect(status()).toEqual(['played', 'played']);
    undoMarks(db, ME, before, 201);
    expect(status()).toEqual(was);
    expect(book().finishedAt).toBeNull();
  });

  it('keeps an episode heard after the mark, and its place', () => {
    showAsPodcast(db, ME, id, 50);
    listen('b/1.mp3', 10, 60);
    const before = marksBefore(db, ME, id);
    setFinished(db, ME, id, true, 200);
    startEpisode(db, ME, id, 'b/2.mp3', 250);
    listen('b/2.mp3', 20, 300);
    undoMarks(db, ME, before, 301);
    expect(resumePoint(db, ME, id)).toMatchObject({ location: 'b/2.mp3', positionMs: 20 * MIN });
    expect(listFolderEpisodes(db, ME, id).map((e) => e.status)).toEqual(['started', 'started']);
  });
});
