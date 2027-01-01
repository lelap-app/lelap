import { describe, expect, it, vi } from 'vitest';

import type { LibraryBook } from '../library/queries';
import { findBook, indexBooks } from './match';

// Only what the index reads of a book; `reads` counts how often its title was asked for.
function book(id: string, title: string, over: Partial<LibraryBook> = {}) {
  const reads = vi.fn(() => title);
  const made = { id, author: 'Author', source: 'local', missing: false, ...over };
  Object.defineProperty(made, 'title', { get: reads, enumerable: true });
  return { book: made as LibraryBook, reads };
}

describe('indexBooks', () => {
  it('gives the same index for the same list, so screens share one', () => {
    const all = [book('a', 'Dune').book, book('b', 'Emma').book];
    expect(indexBooks(all)).toBe(indexBooks(all));
  });

  it('works out only the titles of books that are new in the list', () => {
    const kept = book('a', 'Dune');
    indexBooks([kept.book, book('b', 'Emma').book]);
    kept.reads.mockClear();

    const renamed = book('b', 'Persuasion');
    const index = indexBooks([kept.book, renamed.book]);

    expect(kept.reads).not.toHaveBeenCalled();
    expect(findBook(index, 'Persuasion', [])?.id).toBe('b');
    expect(findBook(index, 'Emma', [])).toBeNull();
    expect(findBook(index, 'The Dune', [])?.id).toBe('a');
  });

  it('keeps every book of one title and leaves out episodes and missing books', () => {
    const index = indexBooks([
      book('a', 'Dune').book,
      book('b', 'Dune (Dune, #1)').book,
      book('c', 'Dune', { source: 'feed' }).book,
      book('d', 'Dune', { missing: true }).book,
    ]);
    expect(index.get('dune')?.map((b) => b.id)).toEqual(['a', 'b']);
  });
});
