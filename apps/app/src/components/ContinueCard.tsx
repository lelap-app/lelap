// Home's card for the book the listener is in the middle of.
import { chapterTitleAt, type LibraryBook } from '@lelap/core';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';

import { hint } from '../a11y';
import { t } from '../i18n';
import { Icon } from './Icon';
import { formatLeft } from '../format';
import { useLargeText } from '../layout';
import { BookCover, coverUri } from './BookCover';
import { db } from '../db';
import { useLibrary } from '../player';
import { profileId } from '../profile';
import { useColors } from '../theme';

export function ContinueCard({ book, onPress }: { book: LibraryBook; onPress: () => void }) {
  const colors = useColors();
  const { version } = useLibrary();
  // Beside the cover there is no room for a whole word of the caption in large text.
  const large = useLargeText();
  const caption = (
    <Text className={`text-caption uppercase tracking-wider text-muted ${large ? 'w-full' : ''}`}>
      {t('Continue listening')}
    </Text>
  );
  // `version` is the signal to re-read the database: chapters found from silences arrive later.
  const chapter = useMemo(
    () => chapterTitleAt(db, book.id, book.bookPositionMs, profileId),
    [book.id, book.bookPositionMs, version],
  );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      {...hint(t('Plays from where you stopped'))}
      className={`mx-4 flex-row items-center gap-4 rounded-xl bg-raised p-3 active:opacity-80 ${large ? 'flex-wrap' : ''}`}
    >
      {large && caption}
      <BookCover uri={coverUri(book)} title={book.title} size={72} />
      <View className="flex-1 gap-1">
        {!large && caption}
        <Text numberOfLines={2} className="text-body font-semibold text-paper">
          {book.title}
        </Text>
        {chapter !== null && (
          <Text numberOfLines={1} className="text-detail text-soft">
            {chapter}
          </Text>
        )}
        {book.durationMs > 0 && (
          <Text className="text-detail text-soft">
            {formatLeft(book.durationMs - book.bookPositionMs)}
          </Text>
        )}
      </View>
      <View className="h-12 w-12 items-center justify-center rounded-full bg-amber">
        <Icon name="play" size={22} color={colors.ink} />
      </View>
    </Pressable>
  );
}
