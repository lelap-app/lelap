// The Downloads screen's Finished group: which books are in it, and removing them together.
import { type DownloadEntry, finishedDownloads, stillOffered, streamedFinished } from '@lelap/core';
import { useQuery } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import { useMemo, useState } from 'react';

import { fetcher } from './addons';
import { db } from './db';
import { showAlert } from './dialog';
import { deleteDownload } from './downloads';
import { t } from './i18n';
import * as audio from './platform/audio';
import { useLibrary, usePlayerState } from './player';
import { profileId } from './profile';

type Playing = Pick<
  audio.PlayerState,
  'bookId' | 'playing' | 'buffering' | 'waitingForCall' | 'ended'
>;

/** The book playing, or about to go on after buffering or a call; a paused one is not in use. */
const playingBook = (state: Playing): string | null =>
  !state.ended && (state.playing || state.buffering || state.waitingForCall) ? state.bookId : null;

const NONE: ReadonlySet<string> = new Set();
/** An add-on's answer older than this is asked for again before anything is removed. */
const ANSWER_FRESH_MS = 60_000;

/**
 * The finished downloads that can go together, and `remove`, which asks first. Books from add-ons
 * join once their add-on said it still has them, so offline they stay out.
 */
export function useFinishedDownloads(): {
  finished: DownloadEntry[];
  busy: boolean;
  remove: () => void;
} {
  const { version, refresh } = useLibrary();
  const playing = playingBook(usePlayerState());
  const network = useNetworkState();
  const [busy, setBusy] = useState(false);
  // `version` is the signal to re-read the database.
  const toAsk = useMemo(() => streamedFinished(db, profileId, playing), [version, playing]);
  const answer = useQuery({
    queryKey: ['still-offered', toAsk],
    queryFn: () => stillOffered(fetcher, db, toAsk),
    enabled: toAsk.length > 0,
    // Asked on every visit; offline it fails at once, which counts as no.
    staleTime: 0,
    networkMode: 'always',
    placeholderData: (before) => before,
  });
  const offered = answer.data ?? NONE;
  const finished = useMemo(
    () => finishedDownloads(db, profileId, { playing, offered }),
    [version, playing, offered],
  );

  const clear = async (confirmed: DownloadEntry[], stillThere: ReadonlySet<string>) => {
    // The dialog may have stood open while something changed, such as a book that plays again.
    const state = await audio.getState();
    const now = { playing: playingBook(state), offered: stillThere };
    const still = new Set(finishedDownloads(db, profileId, now).map((d) => d.bookId));
    for (const { bookId } of confirmed) {
      if (still.has(bookId)) await deleteDownload(bookId);
    }
  };

  const run = (task: () => Promise<void>) => {
    setBusy(true);
    void task()
      .catch((error: unknown) =>
        showAlert(t('Downloads'), error instanceof Error ? error.message : String(error)),
      )
      .finally(() => {
        setBusy(false);
        refresh();
      });
  };

  const remove = () =>
    run(async () => {
      const old = toAsk.length > 0 && Date.now() - answer.dataUpdatedAt > ANSWER_FRESH_MS;
      const stillThere = old ? ((await answer.refetch()).data ?? NONE) : offered;
      // Never more than the group showed when the button was pressed.
      const shown = new Set(finished.map((d) => d.bookId));
      const list = finishedDownloads(db, profileId, { playing, offered: stillThere }).filter((d) =>
        shown.has(d.bookId),
      );
      if (list.length === 0) {
        showAlert(
          t('Nothing was removed'),
          t('The add-ons didn’t say they still have these books, so the downloads stay.'),
        );
        return;
      }
      const lines = [
        list.length === 1
          ? t('The book stays in your library and streams while online.')
          : t('The books stay in your library and stream while online.'),
        ...(network.isConnected === false
          ? [t('You’re offline now: a removed book needs a connection to play.')]
          : []),
      ];
      showAlert(
        list.length === 1
          ? t('Remove 1 finished download?')
          : t('Remove {n} finished downloads?', { n: list.length }),
        lines.join('\n\n'),
        [
          { text: t('Keep'), style: 'cancel' },
          {
            text: t('Remove'),
            style: 'destructive',
            onPress: () => run(() => clear(list, stillThere)),
          },
        ],
      );
    });

  return { finished, busy, remove };
}
