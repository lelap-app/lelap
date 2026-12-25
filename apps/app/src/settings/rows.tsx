// The pieces of Settings pages (M133): the page, headers, rows and choices.
import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatTimeOfDay } from '../format';
import { t } from '../i18n';
import { READABLE, useLargeText, useWide } from '../layout';
import { useColors } from '../theme';
import { Icon, IconButton } from '../components/Icon';
import { ScreenHeader } from '../components/ScreenHeader';
import { MiniPlayer } from '../components/MiniPlayer';
import { Pill } from '../components/Pill';
import { RowLabel } from '../components/TextButton';

const DAY_MINUTES = 24 * 60;
// The bedtime window moves in half hours.
const BEDTIME_STEP = 30;

/** Settings and each of its pages (M133): Back, a heading, the rows and the mini player. */
export function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const wide = useWide();
  return (
    <View className="flex-1 bg-night">
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: 24,
          ...(wide ? READABLE : {}),
        }}
      >
        <ScreenHeader title={title} />
        {children}
      </ScrollView>
      <MiniPlayer />
    </View>
  );
}

/**
 * A settings page's second heading level, in small capitals over a few rows. `about` puts an
 * information button beside it.
 */
export function SectionHeader({
  text,
  about,
}: {
  text: string;
  about?: { label: string; onPress: () => void };
}) {
  const colors = useColors();
  const heading = (
    <Text accessibilityRole="header" className="text-caption uppercase tracking-wider text-muted">
      {text}
    </Text>
  );
  if (!about) return <View className="pt-6">{heading}</View>;
  return (
    <View className="-mb-3 flex-row items-center pt-3">
      {heading}
      <IconButton
        name="info"
        size={18}
        label={about.label}
        color={colors.muted}
        onPress={about.onPress}
      />
    </View>
  );
}

export function Choice({
  label,
  active,
  onPress,
  swatch,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  /** A dot in this colour before the label, for an accent. */
  swatch?: string;
}) {
  return (
    <Pill
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      aria-selected={active}
      // A chosen accent keeps its dot: filled with the accent itself, the dot would vanish.
      className={`flex-row items-center gap-2 rounded-full border px-4 py-2 ${
        active
          ? swatch === undefined
            ? 'border-amber bg-amber'
            : 'border-2 border-amber'
          : 'border-line'
      }`}
    >
      {swatch !== undefined && (
        <View aria-hidden style={{ backgroundColor: swatch }} className="h-3 w-3 rounded-full" />
      )}
      <Text className={active ? (swatch === undefined ? 'text-ink' : 'text-paper') : 'text-soft'}>
        {label}
      </Text>
    </Pill>
  );
}

export function Row({
  label,
  detail,
  children,
}: {
  label: string;
  detail?: string;
  children?: ReactNode;
}) {
  const large = useLargeText();
  return (
    <View
      className={`flex-row items-center gap-4 border-b border-line py-4 ${large ? 'flex-wrap justify-end' : ''}`}
    >
      {/* In large text the label keeps half the row; buttons without room go below it. */}
      <View className={`gap-1 ${large ? 'min-w-[50%] shrink grow basis-1/2' : 'flex-1'}`}>
        <Text className="text-body text-paper">{label}</Text>
        {detail !== undefined && <Text className="text-detail text-muted">{detail}</Text>}
      </View>
      <RowLabel.Provider value={label}>{children}</RowLabel.Provider>
    </View>
  );
}

/**
 * A row that opens another screen: the whole row is the button, with what is there now as its
 * detail and a chevron at the end. Amber words in a row only act, they never navigate (M149).
 */
export function LinkRow({
  label,
  detail,
  onPress,
}: {
  label: string;
  detail?: string | undefined;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      className="min-h-12 flex-row items-center gap-4 border-b border-line py-4 active:bg-raised"
    >
      <View className="flex-1 gap-1">
        <Text className="text-body text-paper">{label}</Text>
        {detail !== undefined && detail !== '' && (
          <Text className="text-detail text-muted">{detail}</Text>
        )}
      </View>
      <Icon name="forward" size={20} color={colors.muted} />
    </Pressable>
  );
}

/** A line of the Settings list: a group's name over what it is set to now, opening its page. */
export function GroupLine({
  title,
  parts,
  onPress,
}: {
  title: string;
  /**
   * What is set now, each part short; shown joined by dots. A part with `spoken` is read out in
   * that form, such as “30 seconds” for “30 s”.
   */
  parts: (string | { text: string; spoken: string })[];
  onPress: () => void;
}) {
  const colors = useColors();
  const summary = parts.map((p) => (typeof p === 'string' ? p : p.text)).join(' · ');
  const spoken = parts.map((p) => (typeof p === 'string' ? p : p.spoken));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      // Commas, so a screen reader pauses between the parts instead of saying “dot”.
      accessibilityLabel={[title, ...spoken].join(', ')}
      className="min-h-12 flex-row items-center gap-4 border-b border-line py-4 active:bg-raised"
    >
      <View className="flex-1 gap-1">
        <Text className="text-body text-paper">{title}</Text>
        {summary !== '' && <Text className="text-detail text-muted">{summary}</Text>}
      </View>
      <Icon name="forward" size={20} color={colors.muted} />
    </Pressable>
  );
}

/** A time of day with − and + buttons, half an hour per press. */
export function TimeStepper({
  label,
  minutes,
  onChange,
}: {
  label: string;
  minutes: number;
  onChange: (minutes: number) => void;
}) {
  const step = (by: number) => onChange((minutes + by + DAY_MINUTES) % DAY_MINUTES);
  return (
    <View className="flex-row items-center gap-3">
      <Text className="min-w-12 text-soft">{label}</Text>
      <Pressable
        onPress={() => step(-BEDTIME_STEP)}
        accessibilityRole="button"
        accessibilityLabel={t('{time}, 30 minutes earlier', { time: label })}
        className="h-12 w-12 items-center justify-center rounded-full border border-line active:bg-raised"
      >
        <Text maxFontSizeMultiplier={1.5} className="max-text-[1.5] text-section text-paper">
          −
        </Text>
      </Pressable>
      <Text
        accessibilityLiveRegion="polite"
        className="min-w-16 text-center text-section text-paper"
      >
        {formatTimeOfDay(minutes)}
      </Text>
      <Pressable
        onPress={() => step(BEDTIME_STEP)}
        accessibilityRole="button"
        accessibilityLabel={t('{time}, 30 minutes later', { time: label })}
        className="h-12 w-12 items-center justify-center rounded-full border border-line active:bg-raised"
      >
        <Text maxFontSizeMultiplier={1.5} className="max-text-[1.5] text-section text-paper">
          +
        </Text>
      </Pressable>
    </View>
  );
}
