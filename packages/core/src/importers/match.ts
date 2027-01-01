// Matching an imported book with the library by title and author.
import type { Db } from '../db';
import { type HiddenFilter, type LibraryBook, listAllBooks } from '../library/queries';

// Other apps name books by title and author; Lelap's library has only what the files' tags
// say. Matching ignores case, accents, punctuation, subtitles and series notes.

const fold = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** One bracket in a title. It stops at a second “(”, so a title full of them stays quick. */
export const BRACKET = /\([^()]*\)/g;

/** A title without its series note ("(Dune, #1)"), subtitle and leading article. */
export function titleKey(title: string): string {
  const main =
    title.replace(BRACKET, (b) => (/#\s*\d/.test(b) ? '' : b)).split(/[:;]| - /)[0] ?? title;
  return fold(main).replace(/^(the|a|an) /, '');
}

/** The words of an author's name, so "Le Guin, Ursula K." and "Ursula K. Le Guin" agree. */
function authorWords(author: string): Set<string> {
  return new Set(
    fold(author)
      .split(' ')
      .filter((w) => w.length > 1),
  );
}

export function sameAuthor(a: string, b: string): boolean {
  const left = authorWords(a);
  const right = authorWords(b);
  if (left.size === 0 || right.size === 0) return true;
  // The surname is usually the only word both spellings share.
  return [...left].some((w) => right.has(w));
}

/**
 * Books (not podcast episodes) on this device, indexed by title key. Hidden books too unless
 * `show` says otherwise: an import still finds a book the listener hid.
 */
export function bookIndex(
  db: Db,
  profileId: string,
  show: HiddenFilter = 'all',
): Map<string, LibraryBook[]> {
  return indexBooks(listAllBooks(db, profileId, show));
}

// A book's title key, kept while the library reader keeps the book's object (M126), so a pause
// with 10,000 books works out one title and not all of them.
const keys = new WeakMap<LibraryBook, string>();

function keyOf(book: LibraryBook): string {
  let key = keys.get(book);
  if (key === undefined) keys.set(book, (key = titleKey(book.title)));
  return key;
}

// The index of a list, for the badges and the availability marks, which both ask for it.
const indexes = new WeakMap<LibraryBook[], Map<string, LibraryBook[]>>();

/** `bookIndex` from books already read. The same list gives the same index: change neither. */
export function indexBooks(all: LibraryBook[]): Map<string, LibraryBook[]> {
  const made = indexes.get(all);
  if (made) return made;
  const index = new Map<string, LibraryBook[]>();
  for (const book of all) {
    if (book.source === 'feed' || book.missing) continue;
    const key = keyOf(book);
    const same = index.get(key);
    if (same) same.push(book);
    else index.set(key, [book]);
  }
  indexes.set(all, index);
  return index;
}

/** The library book with this title by this author, if exactly one fits. */
export function findBook(
  index: Map<string, LibraryBook[]>,
  title: string,
  authors: string[],
): LibraryBook | null {
  const candidates = (index.get(titleKey(title)) ?? []).filter(
    (b) =>
      b.author === null ||
      authors.length === 0 ||
      authors.some((a) => sameAuthor(a, b.author ?? '')),
  );
  return candidates.length === 1 ? (candidates[0] ?? null) : null;
}
