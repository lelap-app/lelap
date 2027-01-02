import { and, desc, eq, isNull } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { createPlannedDb } from '../../test/db';
import type { Db } from '../db';
import { DEFAULT_PROFILE_ID as ME } from '../profiles';
import { books, episodes, libraryEntries, podcasts, profiles, subscriptions } from '../schema';
import { newestUnfinishedEpisodes } from './repository';

const OTHER = 'other-profile';
const DAY = 86_400_000;

/** As it was before M126: every episode read, the first of each show kept. */
function readingThemAll(db: Db, profileId: string) {
  const newest = new Map<string, unknown>();
  const rows = db
    .select({
      id: episodes.id,
      podcastId: episodes.podcastId,
      bookId: episodes.bookId,
      publishedAt: episodes.publishedAt,
    })
    .from(episodes)
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.podcastId, episodes.podcastId), eq(subscriptions.profileId, profileId)),
    )
    .leftJoin(
      libraryEntries,
      and(eq(libraryEntries.bookId, episodes.bookId), eq(libraryEntries.profileId, profileId)),
    )
    .where(isNull(libraryEntries.finishedAt))
    .orderBy(episodes.podcastId, desc(episodes.publishedAt))
    .all();
  for (const { podcastId, ...episode } of rows) {
    if (!newest.has(podcastId)) newest.set(podcastId, episode);
  }
  return [...newest.values()];
}

/** 24 shows: some dates alike or missing, some episodes finished, some shows not followed. */
function seed(db: Db): void {
  db.insert(profiles).values({ id: OTHER, name: 'Other', createdAt: 0, updatedAt: 0 }).run();
  for (let p = 0; p < 24; p++) {
    // Not in the order of their names.
    const podcastId = `show-${(p * 7) % 24}`;
    const row = {
      id: podcastId,
      feedUrl: `https://f.example/${p}`,
      title: podcastId,
      updatedAt: 0,
    };
    db.insert(podcasts).values(row).run();
    for (const profileId of [ME, OTHER]) {
      if (p % 5 === (profileId === ME ? 4 : 3)) continue;
      db.insert(subscriptions)
        .values({ profileId, podcastId, subscribedAt: 1, updatedAt: 1 })
        .run();
    }
    for (let e = 0; e < 6; e++) {
      const id = `episode-${p}-${(e * 5) % 6}`;
      const bookId = e % 2 === 0 ? `book-${id}` : null;
      if (bookId) {
        db.insert(books)
          .values({
            id: bookId,
            location: bookId,
            kind: 'file',
            source: 'feed',
            title: id,
            durationMs: 1,
            addedAt: 0,
            updatedAt: 0,
          }) // prettier-ignore
          .run();
        for (const profileId of [ME, OTHER]) {
          const finished = p % 6 === 1 || (p + e + (profileId === ME ? 0 : 1)) % 3 === 0;
          db.insert(libraryEntries)
            .values({ profileId, bookId, finishedAt: finished ? 9 : null, updatedAt: 0 })
            .run();
        }
      }
      // Every third show: two dates for six episodes; every fourth: none for some or all.
      const day = p % 3 === 0 ? e % 2 : e;
      const undated = p % 4 === 2 && (p % 8 === 2 || e > 2);
      db.insert(episodes)
        .values({
          id,
          podcastId,
          guid: id,
          title: id,
          publishedAt: undated ? null : (day + (p % 2)) * DAY,
          durationMs: 1,
          url: `https://f.example/${id}.mp3`,
          size: 1,
          bookId,
          updatedAt: 0,
        })
        .run();
    }
  }
}

describe('newestUnfinishedEpisodes', () => {
  const { db, plans } = createPlannedDb();
  seed(db);

  it.each([ME, OTHER])('gives what reading every episode gave, in the same order, %s', (who) => {
    const newest = newestUnfinishedEpisodes(db, who);
    expect(newest.length).toBeGreaterThan(15);
    expect(newest).toEqual(readingThemAll(db, who));
  });

  it('looks each show’s newest up, so a large library’s episodes are not all read', () => {
    const queries = plans(() => newestUnfinishedEpisodes(db, ME));
    expect(queries).toHaveLength(1);
    const plan = queries[0]?.plan ?? [];
    expect(plan.some((line) => line.startsWith('CORRELATED'))).toBe(true);
    // Each show's episodes come out of the index by date; only ties are sorted.
    expect(plan).toContain('SEARCH one USING INDEX episodes_podcast_published (podcast_id=?)');
    expect(plan).not.toContain('USE TEMP B-TREE FOR ORDER BY');
  });
});
