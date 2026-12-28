// Searching the listener's own library by title, author and series, without a request.
import { fold } from '@lelap/sdk';

import type { LibraryBook } from './queries';
import type { Series } from './series';

export type LibraryHits = { books: LibraryBook[]; series: Series[] };

// Scripts written without spaces: a word there can start anywhere.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

/** Whether a word of [text] starts with [word]; both folded. */
const hasWord = (text: string, word: string) =>
  UNSPACED.test(word) ? text.includes(word) : ` ${text}`.includes(` ${word}`);

/** 0 for a name that starts with the search, 1 with all its words in the name, else 2 or null. */
function rank(name: string, author: string, query: string, words: string[]): number | null {
  if (name.startsWith(query)) return 0;
  if (words.every((w) => hasWord(name, w))) return 1;
  return words.every((w) => hasWord(name, w) || hasWord(author, w)) ? 2 : null;
}

/**
 * A search over these books and series; every word asked for must start a word of the name or the
 * author, whatever its case and accents. Names that start with the search come first. The names
 * are folded once, at the first search, so each key pressed only compares.
 */
export function librarySearch(
  books: readonly LibraryBook[],
  series: readonly Series[],
): (text: string) => LibraryHits {
  const foldAll = <T>(
    items: readonly T[],
    name: (i: T) => string,
    author: (i: T) => string | null,
  ) => items.map((item) => ({ item, name: fold(name(item)), author: fold(author(item) ?? '') }));
  let folded: {
    books: { item: LibraryBook; name: string; author: string }[];
    series: { item: Series; name: string; author: string }[];
  } | null = null;

  return (text) => {
    const query = fold(text);
    if (query === '') return { books: [], series: [] };
    folded ??= {
      books: foldAll(
        books,
        (b) => b.title,
        (b) => b.author,
      ),
      series: foldAll(
        series,
        (s) => s.name,
        (s) => s.author,
      ),
    };
    const words = query.split(' ');
    const find = <T>(items: { item: T; name: string; author: string }[]): T[] =>
      items
        .flatMap((i) => {
          const at = rank(i.name, i.author, query, words);
          return at === null ? [] : [{ ...i, at }];
        })
        .sort((a, b) => a.at - b.at || a.name.localeCompare(b.name))
        .map((i) => i.item);
    return { books: find(folded.books), series: find(folded.series) };
  };
}
