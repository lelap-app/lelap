import { describe, expect, it } from 'vitest';

import type { LibraryBook } from './queries';
import { librarySearch } from './search';
import type { Series } from './series';

const book = (title: string, author: string | null = null): LibraryBook => ({
  id: title,
  title,
  author,
  coverPath: null,
  coverUrl: null,
  source: 'local',
  server: null,
  downloaded: false,
  durationMs: 3_600_000,
  bookPositionMs: 0,
  addedAt: 0,
  finishedAt: null,
  abandonedAt: null,
  lastPlayedAt: null,
  missing: false,
});

const series = (name: string, author: string | null = null): Series => ({
  key: name,
  keys: [name],
  name,
  author,
  books: [],
  missing: [],
  ordered: false,
  held: [],
  heldTitles: [],
});

const titles = (search: ReturnType<typeof librarySearch>, text: string) =>
  search(text).books.map((b) => b.title);

describe('librarySearch', () => {
  const search = librarySearch(
    [
      book('The Red Badge of Courage', 'Stephen Crane'),
      book('Dracula', 'Bram Stoker'),
      book('Les Misérables', 'Victor Hugo'),
      book('In Search of Dracula', 'Raymond McNally'),
      book('三体', '刘慈欣'),
    ],
    [series('Dracula Files', 'Bram Stoker'), series('Barsetshire', 'Anthony Trollope')],
  );

  it('finds a title from its first letters, the closest first', () => {
    expect(titles(search, 'drac')).toEqual(['Dracula', 'In Search of Dracula']);
  });

  it('finds the books of an author, also with a word of the title', () => {
    expect(titles(search, 'stoker')).toEqual(['Dracula']);
    expect(titles(search, 'dracula stoker')).toEqual(['Dracula']);
    expect(titles(search, 'courage stoker')).toEqual([]);
  });

  it('takes no notice of case, accents and punctuation', () => {
    expect(titles(search, 'LES MISERABLES!')).toEqual(['Les Misérables']);
  });

  it('matches the start of a word, not its middle', () => {
    expect(titles(search, 'cula')).toEqual([]);
  });

  it('matches anywhere in a script without spaces', () => {
    expect(titles(search, '体')).toEqual(['三体']);
  });

  it('finds series by name and author', () => {
    expect(search('drac').series.map((s) => s.name)).toEqual(['Dracula Files']);
    expect(search('trollope').series.map((s) => s.name)).toEqual(['Barsetshire']);
  });

  it('finds nothing for a search without letters or digits', () => {
    expect(search(' … ')).toEqual({ books: [], series: [] });
  });
});
