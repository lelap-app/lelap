// A catalog item as a cover tile or a list row, with its source badge.
import type { Availability } from '@lelap/core';
import type { MetaPreview } from '@lelap/sdk';
import { memo, type ReactElement } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { t } from '../i18n';
import { useArtwork } from '../addons';
import { formatDuration } from '../format';
import { BookCover } from './BookCover';
import { Draggable } from '../drag';
import { useMetaBadges, withBadges } from './CoverBadges';
import { useTheme } from '../theme';

const onDevice = () => (Platform.OS === 'web' ? t('On this device') : t('On this phone'));

/**
 * The words on a badge, also used as the cover's accessibility hint. An item with nothing to play
 * has none: the “Playable only” filter hides those (M149).
 */
export function badgeLabel(availability: Availability): string | undefined {
  if (availability.kind === 'local') return onDevice();
  if (availability.kind === 'stream') return availability.addon;
  return undefined;
}

/**
 * Where an item plays from: on the device (amber) or the add-on that streams it (amber outline).
 * Nothing while the answer is still out, or when nothing plays it.
 */
export function SourceBadge({
  availability,
  onCover = false,
}: {
  availability: Availability | undefined;
  /** On a cover, which keeps its size at large font sizes: grow no more than its other badges. */
  onCover?: boolean;
}) {
  // High contrast puts no text over a picture: the badge covers the cover beneath it.
  const { highContrast } = useTheme();
  if (!availability || availability.kind === 'none') return null;
  const back = highContrast ? 'bg-night' : 'bg-night/85';
  const style = availability.kind === 'local' ? 'border-amber bg-amber' : `border-amber ${back}`;
  const text = availability.kind === 'local' ? 'text-ink' : 'text-amber';
  return (
    <View className={`self-start rounded-full border px-1.5 py-px ${style}`}>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={onCover ? 1.2 : undefined}
        className={`text-caption font-semibold ${onCover ? 'max-text-[1.2]' : ''} ${text}`}
      >
        {badgeLabel(availability)}
      </Text>
    </View>
  );
}

/**
 * A catalog item that can be dragged onto a list, which adds it to the library first (M120). A
 * show is followed from its page, not added to a list.
 */
function DragWork({ meta, children }: { meta: MetaPreview; children: ReactElement }) {
  if (meta.type === 'podcast') return children;
  return (
    <Draggable item={{ kind: 'work', type: meta.type, id: meta.id }} label={meta.name}>
      {children}
    </Draggable>
  );
}

/** A catalog item as a cover tile, for rows and grids. */
export const MetaTile = memo(function MetaTile({
  meta,
  width,
  availability,
  onPress,
  askArtwork = true,
}: {
  meta: MetaPreview;
  width: number;
  availability?: Availability | undefined;
  onPress: (meta: MetaPreview) => void;
  /** False: show only a cover the item has or an earlier request found. */
  askArtwork?: boolean;
}) {
  const cover = useArtwork(meta, { ask: askArtwork });
  const badges = useMetaBadges(meta, width);
  return (
    <DragWork meta={meta}>
      <Pressable
        onPress={() => onPress(meta)}
        accessibilityRole="button"
        accessibilityLabel={withBadges(
          [meta.name, meta.author, availability && badgeLabel(availability)],
          badges,
        )}
        style={{ width }}
        className="gap-1 active:opacity-70"
      >
        <View>
          <BookCover uri={cover} title={meta.name} size={width} badges={badges} />
          <View className="absolute bottom-1.5 inset-x-1.5">
            <SourceBadge onCover availability={availability} />
          </View>
        </View>
        <Text numberOfLines={2} className="text-detail text-paper">
          {meta.name}
        </Text>
        {meta.author !== undefined && (
          <Text numberOfLines={1} className="text-caption text-muted">
            {meta.author}
          </Text>
        )}
      </Pressable>
    </DragWork>
  );
});

/** A catalog item as a list row, for search results. */
export const MetaListRow = memo(function MetaListRow({
  meta,
  availability,
  onPress,
}: {
  meta: MetaPreview;
  availability?: Availability | undefined;
  onPress: (meta: MetaPreview) => void;
}) {
  const cover = useArtwork(meta);
  const badges = useMetaBadges(meta, 56);
  return (
    <DragWork meta={meta}>
      <Pressable
        onPress={() => onPress(meta)}
        accessibilityRole="button"
        accessibilityLabel={withBadges(
          [
            meta.name,
            meta.author,
            meta.durationMs ? formatDuration(meta.durationMs) : null,
            availability && badgeLabel(availability),
          ],
          badges,
        )}
        className="flex-row items-center gap-3 px-4 py-2 active:bg-raised"
      >
        <BookCover uri={cover} title={meta.name} size={56} badges={badges} />
        <View className="flex-1 gap-1">
          <Text numberOfLines={2} className="text-body text-paper">
            {meta.name}
          </Text>
          <Text numberOfLines={1} className="text-detail text-muted">
            {[meta.author, meta.durationMs ? formatDuration(meta.durationMs) : undefined]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <SourceBadge availability={availability} />
        </View>
      </Pressable>
    </DragWork>
  );
});
