import type { LibraryFile, LibraryResponse } from '@lelap/sdk';
import { describe, expect, it } from 'vitest';

import { joinLibraryPages } from './libraryPages';

const file = (n: number): LibraryFile => ({
  path: `Book ${n}/${n}.mp3`,
  url: `https://books.example/${n}.mp3`,
});

/** A library of one file a page, whose cursors come from `nextOf`. */
const library = (nextOf: (page: number) => string | undefined) => {
  const asked: (string | undefined)[] = [];
  const ask = async (cursor: string | undefined): Promise<LibraryResponse> => {
    asked.push(cursor);
    const next = nextOf(asked.length);
    return {
      files: [file(asked.length)],
      headers: { Authorization: `page ${asked.length}` },
      ...(next === undefined ? {} : { next }),
    };
  };
  return { ask, asked };
};

describe('joinLibraryPages', () => {
  it('joins every page, with the login from the first', async () => {
    const { ask, asked } = library((page) => (page < 60 ? `p${page}` : undefined));
    const joined = await joinLibraryPages(ask);
    expect(joined.files).toHaveLength(60);
    expect(joined.headers).toEqual({ Authorization: 'page 1' });
    expect(joined).not.toHaveProperty('next');
    expect(asked.slice(0, 3)).toEqual([undefined, 'p1', 'p2']);
  });

  it('reads one page for a check of the login', async () => {
    const { ask, asked } = library((page) => `p${page}`);
    expect((await joinLibraryPages(ask, { firstOnly: true })).files).toHaveLength(1);
    expect(asked).toHaveLength(1);
  });

  it('refuses a list that goes round in circles instead of taking a part of it', async () => {
    const { ask, asked } = library((page) => `p${page % 3}`);
    await expect(joinLibraryPages(ask)).rejects.toMatchObject({ why: 'circles', files: 4 });
    expect(asked).toHaveLength(4);
  });

  it('refuses a library past its limits, and takes one that just fits', async () => {
    const endless = library((page) => `p${page}`);
    await expect(joinLibraryPages(endless.ask, { maxPages: 5 })).rejects.toMatchObject({
      why: 'too-large',
      files: 5,
    });
    expect(endless.asked).toHaveLength(5);
    const five = () => library((page) => (page < 5 ? `p${page}` : undefined)).ask;
    await expect(joinLibraryPages(five(), { maxFiles: 4 })).rejects.toMatchObject({
      why: 'too-large',
    });
    expect((await joinLibraryPages(five(), { maxFiles: 5, maxPages: 5 })).files).toHaveLength(5);
  });
});
