// Home's row of the other books the listener is in the middle of, under the card for the latest.
import type { LibraryBook } from '@lelap/core';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { hint } from '../a11y';
import { formatLeft } from '../format';
import { t } from '../i18n';
import { BookCover, coverUri } from './BookCover';
import { useBookBadges, withBadges } from './CoverBadges';

const TILE = 104;

function Tile({ book, onPress }: { book: LibraryBook; onPress: (book: LibraryBook) => void }) {
  const badges = useBookBadges(book, TILE);
  const left = book.durationMs > 0 ? formatLeft(book.durationMs - book.bookPositionMs) : null;
  return (
    <Pressable
      onPress={() => onPress(book)}
      accessibilityRole="button"
      accessibilityLabel={withBadges(left === null ? [book.title] : [book.title, left], badges)}
      {...hint(t('Plays from where you stopped'))}
      style={{ width: TILE }}
      className="gap-1 active:opacity-80"
    >
      <BookCover uri={coverUri(book)} title={book.title} size={TILE} badges={badges} />
      <Text numberOfLines={2} className="text-detail text-paper">
        {book.title}
      </Text>
      {left !== null && <Text className="text-caption text-muted">{left}</Text>}
    </Pressable>
  );
}

/** The other started books, the latest played first; a press goes on where each stopped. */
export function AlsoListening({
  books,
  onPress,
}: {
  books: LibraryBook[];
  onPress: (book: LibraryBook) => void;
}) {
  if (books.length === 0) return null;
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="px-4 text-section font-semibold text-paper">
        {t('Also in progress')}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
      >
        {books.map((book) => (
          <Tile key={book.id} book={book} onPress={onPress} />
        ))}
      </ScrollView>
    </View>
  );
}
