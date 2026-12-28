// Opening a book from the Library, Search or Home: the player, its episodes, or why neither can.
import { type LibraryBook, showsAsPodcast } from '@lelap/core';
import type { useRouter } from 'expo-router';

import { db } from './db';
import { showAlert } from './dialog';
import { t } from './i18n';
import { openPlayer } from './navigation';
import { playBook } from './player';
import { profileId } from './profile';

/** Plays a book from the Library or Search and shows the player. */
export async function openBook(
  router: ReturnType<typeof useRouter>,
  book: LibraryBook,
): Promise<void> {
  if (book.missing) {
    showAlert(
      t('Files not found'),
      t('Lelap keeps your place until the files are back in the folder.'),
    );
    return;
  }
  // A book shown as a podcast opens its episodes instead (M157).
  if (showsAsPodcast(db, profileId, book.id)) {
    router.push({ pathname: '/folder', params: { id: book.id } });
    return;
  }
  await playAndShow(router, book.id);
}

/** Plays a book from its place and shows the player, or says why it can't. */
export async function playAndShow(
  router: ReturnType<typeof useRouter>,
  bookId: string,
): Promise<void> {
  try {
    await playBook(bookId);
    openPlayer(router);
  } catch (error) {
    showAlert(t('Cannot play'), error instanceof Error ? error.message : String(error));
  }
}
