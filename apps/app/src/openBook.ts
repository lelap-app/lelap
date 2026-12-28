// Opening a book tapped in a list: the player, its episodes, or why neither can.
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
  try {
    await playBook(book.id);
    openPlayer(router);
  } catch (error) {
    showAlert(t('Cannot play'), error instanceof Error ? error.message : String(error));
  }
}
