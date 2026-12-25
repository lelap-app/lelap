// The page of an add-on's podcast that has no feed: the episodes its meta lists.
import type { InstalledAddon } from '@lelap/core';
import type { Episode, Meta } from '@lelap/sdk';
import { useRouter } from 'expo-router';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useArtwork } from '../addons';
import { formatDate, formatDuration } from '../format';
import { t } from '../i18n';
import { READABLE, useLargeText, useWide } from '../layout';
import { openItem } from '../navigation';
import { BookCover } from './BookCover';
import { ScreenHeader } from './ScreenHeader';

/** When it came out and how long it is; a date the add-on wrote wrongly is left out. */
const details = (e: Episode) => {
  const released = Date.parse(e.released ?? '');
  return [
    Number.isFinite(released) ? formatDate(released) : null,
    e.durationMs ? formatDuration(e.durationMs) : null,
  ]
    .filter(Boolean)
    .join(' · ');
};

/**
 * A podcast an add-on lists without a feed (M3), so there is nothing to subscribe to: its episodes
 * in the add-on's order, each opening the page a catalog's item of type `episode` has.
 */
export function AddonPodcastPage({
  meta,
  addon,
  episodes,
  onBack,
  column,
}: {
  meta: Meta;
  addon: InstalledAddon;
  episodes: Episode[];
  onBack: () => void;
  column: boolean;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const large = useLargeText();
  const artwork = useArtwork({ id: meta.id, type: meta.type, cover: meta.cover });
  return (
    <FlatList
      className="flex-1 bg-night"
      data={episodes}
      keyExtractor={(e, index) => `${index}:${e.id}`}
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 24,
        ...(wide && !column ? READABLE : {}),
      }}
      ListHeaderComponent={
        <View className="gap-4 px-4 pb-2">
          <ScreenHeader back={column ? 'close' : 'back'} onBack={onBack} />
          <View className="flex-row gap-4">
            <BookCover uri={artwork} title={meta.name} size={112} />
            <View className="flex-1 justify-center gap-1">
              <Text accessibilityRole="header" className="text-heading font-semibold text-paper">
                {meta.name}
              </Text>
              {meta.author && <Text className="text-soft">{meta.author}</Text>}
              <Text className="text-caption text-muted">
                {t('From {name}', { name: addon.manifest.name })}
              </Text>
            </View>
          </View>
          {meta.description && (
            <Text numberOfLines={4} className="text-detail leading-5 text-soft">
              {meta.description}
            </Text>
          )}
          <Text
            accessibilityRole="header"
            className="pt-2 text-caption uppercase tracking-wider text-muted"
          >
            {episodes.length === 1 ? t('1 episode') : t('{n} episodes', { n: episodes.length })}
          </Text>
        </View>
      }
      renderItem={({ item: e }) => {
        const line = details(e);
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => openItem(router, { type: 'episode', id: e.id })}
            className="min-h-12 justify-center gap-1 border-b border-line px-4 py-3 active:bg-raised"
          >
            <Text numberOfLines={2} className="text-body text-paper">
              {e.title}
            </Text>
            {line !== '' && (
              <Text numberOfLines={large ? undefined : 1} className="text-detail text-muted">
                {line}
              </Text>
            )}
          </Pressable>
        );
      }}
    />
  );
}
