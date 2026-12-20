// Joins a library an add-on lists in pages (revision 9) into one, and refuses a part of one.
import type { LibraryResponse } from '@lelap/sdk';

/** Pages of one library the app asks for before it gives up. */
const MAX_PAGES = 1000;
/** Files of one library, over all its pages. */
const MAX_FILES = 200_000;

/**
 * A library that could not be read whole. A scan takes what is not listed as gone from the server,
 * so a part of a library must never pass for all of it.
 */
export class IncompleteLibraryError extends Error {
  constructor(
    readonly why: 'too-large' | 'circles',
    /** Files read before it stopped. */
    readonly files: number,
  ) {
    super(
      why === 'circles'
        ? 'The add-on listed the same page twice.'
        : `The library goes on after ${files} files.`,
    );
  }
}

/**
 * Asks for page after page and returns the files of all of them; the logins and settings come
 * from the first. `firstOnly` stops after one page, for a check of the login.
 */
export async function joinLibraryPages(
  ask: (cursor: string | undefined) => Promise<LibraryResponse>,
  {
    firstOnly = false,
    maxPages = MAX_PAGES,
    maxFiles = MAX_FILES,
  }: { firstOnly?: boolean; maxPages?: number; maxFiles?: number } = {},
): Promise<LibraryResponse> {
  const { next: second, ...first } = await ask(undefined);
  if (firstOnly) return first;
  const files = [...first.files];
  const seen = new Set<string>();
  for (let next = second, pages = 1; next; pages++) {
    // A cursor seen before would go round in circles.
    if (seen.has(next)) throw new IncompleteLibraryError('circles', files.length);
    if (pages >= maxPages) throw new IncompleteLibraryError('too-large', files.length);
    seen.add(next);
    const page = await ask(next);
    for (const file of page.files) files.push(file);
    if (files.length > maxFiles) throw new IncompleteLibraryError('too-large', maxFiles);
    next = page.next;
  }
  return { ...first, files };
}
