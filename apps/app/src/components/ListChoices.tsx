// The hand-made lists a book or an episode can go on, and a new one.
import { addToPlaylist, createPlaylist, listPlaylists } from '@lelap/core';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView } from 'react-native';

import { db, newId } from '../db';
import { t } from '../i18n';
import { profileId } from '../profile';
import { SheetRow } from './SheetRow';

/** The hand-made lists a book or an episode can go on, and a new one; for inside a sheet. */
export function ListChoices({
  bookId,
  newLabel,
  onAdded,
  onClose,
}: {
  /** Asked for when a list is chosen: an episode becomes a book only then. */
  bookId: () => string;
  newLabel: string;
  onAdded: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const lists = useMemo(() => listPlaylists(db, profileId).filter((p) => p.rule === null), []);
  const add = (listId: string) => {
    addToPlaylist(db, profileId, listId, bookId(), Date.now());
    onAdded();
    onClose();
  };
  return (
    <ScrollView>
      {lists.map((list) => (
        <SheetRow key={list.id} icon="chapters" label={list.name} onPress={() => add(list.id)} />
      ))}
      <SheetRow
        icon="plus"
        label={newLabel}
        onPress={() => {
          const id = createPlaylist(
            db,
            profileId,
            newId,
            { name: t('New list'), rule: null },
            Date.now(),
          );
          add(id);
          router.push({ pathname: '/list', params: { id, rename: '1' } });
        }}
      />
    </ScrollView>
  );
}
