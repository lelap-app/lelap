// The player: cover, scrubber, controls and its tools.
import {
  addBookmark,
  chapterAt,
  chapterJump,
  deleteBookmark,
  getBook,
  bookHistory,
  isLiveBook,
  isUndoableJump,
  offersGoBack,
  UNDO_SHOWN_MS,
  getSettings,
  listBookmarks,
  parseSeries,
  setBookmarkNote,
  setSpeed,
  SPEED_STEPS,
  toBookPosition,
  parseTime,
  removeFoundChapters,
  resetOwnChapters,
  coverOnTable,
  toolsInOneRow,
  playerButtons,
} from '@lelap/core';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hint } from '../a11y';
import { t } from '../i18n';
import { PressScale } from './Motion';
import { PreparingLine } from './Preparing';
import { BookCover, coverUri } from './BookCover';
import { ActionSheet } from './ActionSheet';
import { BookmarksSheet } from './BookmarksSheet';
import { CastSheet } from './CastSheet';
import { SleepStopBanner } from './SleepStopBanner';
import { NextInSeries } from './NextInSeries';
import { ListBanner } from './ListBanner';
import { openSeriesOf } from '../series';
import { ChaptersSheet } from './ChaptersSheet';
import { HistorySheet } from './HistorySheet';
import { UndoBar, type UndoNotice } from './UndoBar';
import { Icon, IconButton, type IconName } from './Icon';
import { Scrubber, type ScrubMark } from './Scrubber';
import { Sheet } from './Sheet';
import { TextButton } from './TextButton';
import { Button } from './Button';
import { TextField } from './TextField';
import { SoundSheet, useSound } from './SoundSheet';
import { CASTING_SUPPORTED, useCastAvailable, useCasting } from '../casting';
import { db, newId } from '../db';
import { showAlert } from '../dialog';
import { HeadphoneBanner } from '../devices';
import { formatClock, formatLeft } from '../format';
import { languageName } from '../languageName';
import * as history from '../history';
import * as audio from '../platform/audio';
import { useFontScale } from '../platform/fontScale';
import { askLocalNetwork, useLocalNetworkCause } from '../localNetwork';
import {
  playPause,
  playerProfile,
  reloadBook,
  seekToBookPosition,
  streamsFromLocalNetwork,
  updateChapters,
  useLibrary,
  usePlayerState,
} from '../player';
import { playClip } from '../clips';
import { soundbitesOf, transcriptOf, useChapterImage } from '../podcasting';
import { canSharePlace, CLIP_BACK_MS, sharePlace } from '../sharePlace';
import { SoundbitesSheet } from './SoundbitesSheet';
import { canFindChapters, findChapters, stopFindingChapters, useSilenceScans } from '../silences';
import { profileId } from '../profile';
import { useColors } from '../theme';

const SLEEP_MINUTES = [5, 15, 30, 45, 60];
const MORE_MINUTES = 10;

function Control({
  icon,
  label,
  onPress,
  value,
  compact,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  value?: string;
  compact: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={compact ? 4 : 8}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={`h-14 ${compact ? 'w-12' : 'w-14'} items-center justify-center rounded-full active:bg-raised`}
    >
      <Icon
        name={icon}
        size={icon === 'skipBack' || icon === 'skipForward' ? 34 : 26}
        {...(value === undefined ? {} : { value })}
      />
    </Pressable>
  );
}

type ToolProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  /** What a screen reader says when the short label alone is unclear, such as “Speed, 1.5×”. */
  spoken?: string;
  /** In the row; the rest wait under More. */
  shown?: boolean;
};

/** Icon over a short label, as in the bottom row of the design sketch. */
function Tool({
  icon,
  label,
  onPress,
  active = false,
  spoken,
  width,
}: ToolProps & { width: number }) {
  const colors = useColors();
  const color = active ? colors.amber : colors.soft;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      style={{ width: `${width}%` }}
      className="min-h-12 items-center gap-1 rounded-xl px-0.5 py-2 active:bg-raised"
    >
      <Icon name={icon} size={22} color={color} />
      <Text numberOfLines={2} style={{ color }} className="text-center text-caption font-semibold">
        {label}
      </Text>
    </Pressable>
  );
}

// The narrowest a tool gets at normal text size; “Soundbites” or “12 bookmarks” fit whole.
const TOOL_MIN_WIDTH = 76;

/**
 * The tools under the controls: the few used while listening, and More for the rest. When they
 * don't fit side by side, as on a narrow phone or with large text, they wrap into rows of equal
 * count rather than cutting labels short. With `oneRow` those that don't fit go under More instead.
 */
function ToolRow({
  tools,
  oneRow = false,
}: {
  tools: (ToolProps & { key: string })[];
  oneRow?: boolean;
}) {
  const dims = useWindowDimensions();
  const fontScale = useFontScale();
  const [more, setMore] = useState(false);
  // Until measured, about the screen less the page's sides.
  const [width, setWidth] = useState(dims.width - 48);
  const fit = Math.max(1, Math.floor(width / (TOOL_MIN_WIDTH * Math.max(1, fontScale))));
  const inRow = oneRow ? toolsInOneRow(tools, fit) : tools.filter((tool) => tool.shown);
  const rest = tools.filter((tool) => !inRow.includes(tool));
  const row: (ToolProps & { key: string })[] = [
    ...inRow,
    ...(rest.length > 0
      ? [{ key: 'more', icon: 'more' as const, label: t('More'), onPress: () => setMore(true) }]
      : []),
  ];
  const rows = Math.ceil(row.length / fit);
  const perRow = Math.ceil(row.length / rows);
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      className="flex-row flex-wrap justify-center"
    >
      {row.map(({ key, ...tool }) => (
        <Tool key={key} {...tool} width={100 / perRow} />
      ))}
      <ActionSheet
        title={more ? t('More') : null}
        actions={rest.map((tool) => ({
          icon: tool.icon,
          label: tool.spoken ?? tool.label,
          onPress: tool.onPress,
        }))}
        onClose={() => setMore(false)}
      />
    </View>
  );
}

/** One full-width choice in the sleep timer sheet. */
function SleepOption({
  label,
  onPress,
  active = false,
  muted = false,
}: {
  label: string;
  onPress: () => void;
  active?: boolean;
  muted?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      aria-selected={active}
      className={`flex-row items-center gap-3 rounded-xl px-3 py-3.5 active:bg-line ${active ? 'bg-line' : ''}`}
    >
      <Text
        className={`flex-1 text-body ${active ? 'text-amber' : muted ? 'text-muted' : 'text-paper'}`}
      >
        {label}
      </Text>
      {active && <Icon name="check" size={20} color={colors.amber} />}
    </Pressable>
  );
}

function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  return <Button kind="secondary" size="sm" text={label} onPress={onPress} />;
}

/**
 * The player: the Player screen on a phone, or the pane beside the list on a wide screen
 * (`pane`). A phone turned sideways gets the cover beside the controls, as does the pane `below`
 * a wide tabletop's hinge (M113), which is that many points tall.
 */
// What a live stream keeps in the tool row (M154): no speed, chapters, history or bookmarks.
const LIVE_TOOLS = new Set(['sound', 'sleep', 'cast']);

/** In place of the bar for a live stream (M154): it has no length and no place. */
function LiveBadge() {
  return (
    <View className="flex-row items-center justify-center gap-2 py-3">
      <View className="h-2 w-2 rounded-full bg-danger" />
      <Text className="text-detail font-semibold uppercase tracking-wide text-paper">
        {t('Live')}
      </Text>
    </View>
  );
}

export function PlayerView({ pane = false, below }: { pane?: boolean; below?: number }) {
  const colors = useColors();
  const state = usePlayerState();
  const { version, refresh } = useLibrary();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dims = useWindowDimensions();
  // Below a narrow tabletop's hinge (a flip phone) the controls take the whole half, no cover.
  const coverless = below !== undefined && dims.width < 600;
  const landscape = (below !== undefined && !coverless) || (!pane && dims.width > dims.height);
  // Below a hinge the status bar is on the other half.
  const top = below !== undefined ? 0 : insets.top;
  const [headerHeight, setHeaderHeight] = useState(0);
  const [detailsHeight, setDetailsHeight] = useState(0);
  const around = headerHeight > 0 && detailsHeight > 0 ? headerHeight + detailsHeight : 0;
  const [sheet, setSheet] = useState<
    | 'chapters'
    | 'bookmarks'
    | 'speed'
    | 'sleep'
    | 'sound'
    | 'note'
    | 'cast'
    | 'jump'
    | 'soundbites'
    | 'history'
    | null
  >(null);
  const casting = useCasting();
  const castAvailable = useCastAvailable();
  const [note, setNote] = useState('');
  const [lastBookmark, setLastBookmark] = useState<string | null>(null);
  // The bar covers the chapter; a tap on the note under it switches to the whole book.
  const [wholeBook, setWholeBook] = useState(false);
  const [about, setAbout] = useState(false);
  const [jumpText, setJumpText] = useState('');
  // While the playhead is dragged the page holds still, so moving up for fine scrubbing works.
  const [scrubbing, setScrubbing] = useState(false);
  // Under 304 points the five controls don't fit at full size, as on a 320 dp phone.
  const [controlsWidth, setControlsWidth] = useState(dims.width - 48);
  const { button: buttonSize, play: playSize } = playerButtons(controlsWidth);
  const compact = buttonSize < 56;
  // `version` is the signal to re-read the setting.
  const skipSeconds = useMemo(() => getSettings(db, profileId).skipIntervalMs / 1000, [version]);
  const shakeToExtend = useMemo(() => getSettings(db, profileId).shakeToExtend, [version]);

  const bookId = state.bookId;
  const sound = useSound(bookId);
  // Android 17: a stream from a server at home fails without local network access; say so.
  const localNetworkCause = useLocalNetworkCause(
    state.error !== null && bookId !== null && streamsFromLocalNetwork(bookId),
  );
  // `version` is the signal to re-read the database.
  const detail = useMemo(() => (bookId ? getBook(db, profileId, bookId) : null), [bookId, version]);
  // A live stream (M154) has no place to seek in, no speed, chapters or bookmarks.
  const live = useMemo(() => (bookId ? isLiveBook(db, bookId) : false), [bookId, version]);
  const bookmarks = useMemo(
    () => (bookId ? listBookmarks(db, profileId, bookId) : []),
    [bookId, version],
  );
  const scans = useSilenceScans();
  const canFind = useMemo(() => canFindChapters(detail), [detail]);
  const hasTranscript = useMemo(
    () => (bookId ? transcriptOf(bookId, state.fileLocation) !== null : false),
    [bookId, state.fileLocation, version],
  );
  const soundbites = useMemo(() => (bookId ? soundbitesOf(bookId) : []), [bookId, version]);
  const canShare = useMemo(() => (bookId ? canSharePlace(bookId) : false), [bookId, version]);

  // After a jump of more than a minute, from here or from headphones and the notification while
  // the player is open, the bar offers to go back (M138). Only the listener's tap moves the place.
  const [undo, setUndo] = useState<UndoNotice | null>(null);
  const clearUndo = useCallback(() => setUndo(null), []);
  // The way back is a seek of its own; it doesn't offer going back again.
  const goingBackTo = useRef<number | null>(null);
  useEffect(() => {
    setUndo(null);
    if (!bookId) return;
    return history.onHistory((e) => {
      if (e.bookId !== bookId) return;
      if (goingBackTo.current !== null && e.toMs === goingBackTo.current) {
        goingBackTo.current = null;
        return;
      }
      const now = Date.now();
      if (!isUndoableJump(e) || now - e.at > UNDO_SHOWN_MS) return;
      if (!offersGoBack(bookHistory(db, playerProfile(), bookId, now), e, now)) {
        // The notification's Back went where this bar would have gone.
        setUndo(null);
        return;
      }
      setUndo({
        text: t('Moved from {place}.', { place: formatClock(e.fromMs) }),
        undoText: t('Go back'),
        shownMs: UNDO_SHOWN_MS,
        undo: () => {
          goingBackTo.current = e.fromMs;
          void seekToBookPosition(bookId, e.fromMs).finally(() => {
            goingBackTo.current = null;
          });
        },
      });
    });
  }, [bookId]);
  // An episode's chapters file may change the picture as it plays (M88).
  const chapterImage = useChapterImage(
    bookId,
    detail ? toBookPosition(detail.files, state.fileLocation ?? '', state.positionMs) : 0,
    version,
  );

  if (!bookId || !detail) {
    return (
      <View
        style={{ paddingTop: top }}
        className="flex-1 items-center justify-center gap-4 bg-night"
      >
        <Text className="text-soft">{t('Nothing is playing.')}</Text>
        {/* Beside the list, Back would close the screen next to it instead. */}
        {!pane && <Chip label={t('Back to the library')} onPress={() => router.back()} />}
      </View>
    );
  }

  const { chapters } = detail;
  const [series] = parseSeries(detail.series);
  const total = detail.book.durationMs;
  const position = toBookPosition(detail.files, state.fileLocation ?? '', state.positionMs);
  const current = chapterAt(chapters, position);
  const chapter = chapters[current];
  const chapterStart = chapter?.startMs ?? 0;
  const chapterEnd = chapter ? (chapters[current + 1]?.startMs ?? total) : total;
  const book = wholeBook || !chapter;
  const rangeStart = book ? 0 : chapterStart;
  const rangeEnd = book ? total : chapterEnd;
  const length = Math.max(1, rangeEnd - rangeStart);
  const elapsed = Math.min(length, Math.max(0, position - rangeStart));
  const inRange = (at: number) => at >= rangeStart && at <= rangeEnd;
  const marks: ScrubMark[] = [
    ...(book && chapters.length > 1
      ? chapters.slice(1).map((c) => ({ atMs: c.startMs - rangeStart, kind: 'chapter' as const }))
      : []),
    ...bookmarks
      .filter((b) => inRange(b.bookPositionMs))
      .map((b) => ({ atMs: b.bookPositionMs - rangeStart, kind: 'bookmark' as const })),
  ];
  const jumpTarget = parseTime(jumpText);
  const jump = (bookPositionMs: number) => {
    seek(Math.min(Math.max(0, bookPositionMs), Math.max(0, total - 1_000)));
    setJumpText('');
    setSheet(null);
  };

  const seek = (bookPositionMs: number, action: 'seek' | 'chapter' = 'seek') =>
    void seekToBookPosition(bookId, bookPositionMs, action);
  const previousChapter = () => seek(chapterJump(chapters, position, false) ?? 0, 'chapter');
  const nextChapter = () => {
    const next = chapterJump(chapters, position, true);
    if (next !== null) seek(next, 'chapter');
  };

  const changeSpeed = (speed: number) => {
    void audio.setSpeed(speed);
    setSpeed(db, profileId, bookId, speed, Date.now());
    setSheet(null);
  };

  const bookmark = () => {
    if (!state.fileLocation) return;
    const id = addBookmark(db, profileId, newId, {
      bookId,
      fileLocation: state.fileLocation,
      filePositionMs: state.positionMs,
      note: null,
      now: Date.now(),
    });
    setLastBookmark(id);
    setNote('');
    setSheet('note');
    refresh();
  };

  const saveNote = () => {
    if (lastBookmark) setBookmarkNote(db, profileId, lastBookmark, note, Date.now());
    setSheet(null);
    refresh();
  };

  const timer = state.sleepTimerRemainingMs;
  // Podcasts stop at the end of the episode, books at the end of the chapter (or file).
  const endMode = detail.book.source === 'feed' ? 'episode' : 'chapter';
  const timerPrefix =
    state.sleepTimerMode === 'chapter'
      ? t('ch. ')
      : state.sleepTimerMode === 'episode'
        ? t('ep. ')
        : '';

  const left = total > 0 ? (total - position) / Math.max(0.5, state.speed) : 0;
  const percent = total > 0 ? Math.round((position / total) * 100) : 0;

  // Sideways, the cover fills the height beside the controls. Upright it takes what the header and
  // the controls leave, once measured, so Play and the tools stay on a short screen.
  const beside = (below ?? dims.height) - top - insets.bottom - 48;
  const coverSize = landscape
    ? below !== undefined
      ? coverOnTable(dims.width - 2 * Math.max(insets.left, insets.right), beside)
      : Math.max(120, Math.min(320, beside))
    : Math.round(
        Math.max(
          96,
          Math.min(pane ? 240 : 280, dims.height - top - insets.bottom - 48 - (around || 440)),
        ),
      );

  // From bed, more time takes one press. Not on a flip phone's half, which has no room.
  const counting = timer !== null && state.sleepTimerMode === 'minutes' && !coverless;
  // A phone on its side has no height to spare: there the button goes in the top row alone.
  const short = landscape && dims.height < 480;
  const addTime = (
    <Button
      kind="secondary"
      size="sm"
      text={t('+{n} min', { n: MORE_MINUTES })}
      accessibilityLabel={t('Add {n} minutes to the sleep timer', { n: MORE_MINUTES })}
      onPress={() => void history.timer(() => audio.extendSleepTimer(MORE_MINUTES))}
    />
  );
  const moreTime = counting && (
    <View className="mb-4 flex-row items-center gap-3 rounded-2xl bg-raised py-2 pe-2 ps-4">
      <Icon name="moon" size={20} color={colors.amber} />
      <Text className="flex-1 font-semibold text-paper">
        {t('Stops in {time}', { time: formatClock(timer) })}
      </Text>
      {addTime}
    </View>
  );

  const header = (
    <>
      <View className="flex-row items-center justify-between">
        {pane ? (
          // Beside the list there is nothing to close.
          <View className="w-12" />
        ) : (
          <IconButton
            name="down"
            label={t('Close player')}
            size={26}
            onPress={() => router.back()}
          />
        )}
        {chapters.length > 1 && (
          <Text className="flex-1 text-center text-caption uppercase tracking-widest text-muted">
            {t('Chapter {n} of {total}', { n: current + 1, total: chapters.length })}
          </Text>
        )}
        {short && counting && addTime}
        {Platform.OS === 'android' ? (
          <IconButton
            name="car"
            label={t('Car mode')}
            color={colors.soft}
            onPress={() => router.push('/car')}
          />
        ) : (
          <View className="w-12" />
        )}
      </View>
      <HeadphoneBanner className="mt-2" />
      {/* The web player logs its timer's stop too (M138), so the offer shows there as well. */}
      <SleepStopBanner
        className="mt-2"
        bookId={bookId}
        positionMs={position}
        playing={state.playing}
      />
      <ListBanner className="mt-2" />
      <NextInSeries
        className="mt-2"
        bookId={bookId}
        ended={!state.playing && (state.ended || detail.book.finishedAt !== null)}
      />
    </>
  );

  const cover = (
    <BookCover
      uri={chapterImage ?? coverUri(detail.book)}
      fallbackUri={chapterImage ? coverUri(detail.book) : null}
      title={detail.book.title}
      size={coverSize}
    />
  );

  const details = (
    <>
      {!short && moreTime}
      <View className={`flex-row items-center gap-3 ${landscape ? 'pb-1' : 'pb-4'}`}>
        <View className="flex-1 gap-1">
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            className="text-heading font-semibold text-paper"
          >
            {detail.book.title}
          </Text>
          {live ? (
            <Text numberOfLines={2} accessibilityLiveRegion="polite" className="text-soft">
              {state.nowPlaying ?? detail.book.author ?? ''}
            </Text>
          ) : chapter ? (
            <Pressable
              onPress={() => setSheet('chapters')}
              accessibilityRole="button"
              {...hint(t('Opens the chapters'))}
              className="min-h-12 justify-center"
            >
              <Text numberOfLines={2} className="text-soft">
                {chapter.title}
              </Text>
            </Pressable>
          ) : (
            detail.book.author !== null && <Text className="text-soft">{detail.book.author}</Text>
          )}
          {/* The series (M65, M109), which opens its page, and the narrator. */}
          {series && (
            <Pressable
              onPress={() => openSeriesOf(router, bookId, series.name)}
              accessibilityRole="button"
              {...hint(t('Opens the series'))}
              className="min-h-12 justify-center"
            >
              <Text numberOfLines={1} className="text-detail text-amber">
                {series.position
                  ? t('{series}, book {n}', { series: series.name, n: series.position })
                  : series.name}
              </Text>
            </Pressable>
          )}
          {/* The narrator and the language a server gives (M135). */}
          {(detail.narrator !== null || detail.language !== null) && (
            <Text numberOfLines={1} className="text-detail text-muted">
              {[
                detail.narrator !== null ? t('Read by {names}', { names: detail.narrator }) : null,
                detail.language !== null ? languageName(detail.language) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
          {/* What the book is about, as its server says (M135); a tap shows all of it. */}
          {detail.description !== null && (
            <Pressable
              onPress={() => setAbout((open) => !open)}
              accessibilityRole="button"
              accessibilityState={{ expanded: about }}
              {...hint(about ? t('Shows less') : t('Shows all of it'))}
              className="min-h-12 justify-center"
            >
              <Text numberOfLines={about ? undefined : 2} className="text-detail text-soft">
                {detail.description}
              </Text>
            </Pressable>
          )}
        </View>
        {!live && (
          <Pressable
            onPress={bookmark}
            accessibilityRole="button"
            accessibilityLabel={t('Add bookmark')}
            className="h-12 w-12 items-center justify-center rounded-full bg-raised active:opacity-70"
          >
            <Icon name="bookmarkAdd" size={22} />
          </Pressable>
        )}
      </View>

      {live ? (
        <LiveBadge />
      ) : (
        <Scrubber
          onDragChange={setScrubbing}
          elapsedMs={elapsed}
          lengthMs={length}
          middle={
            total > 0
              ? book && chapter
                ? `${detail.book.source === 'feed' ? t('Whole episode') : t('Whole book')} · ${formatLeft(left)}`
                : `${detail.book.source === 'feed' ? t('Episode') : t('Book')} ${percent}% · ${formatLeft(left)}`
              : undefined
          }
          marks={marks}
          onSeek={(offset) => seek(rangeStart + offset)}
          onPressElapsed={() => setSheet('jump')}
          {...(chapter ? { onPressMiddle: () => setWholeBook((v) => !v) } : {})}
        />
      )}

      <View
        onLayout={(e) => setControlsWidth(e.nativeEvent.layout.width)}
        className={`flex-row items-center ${live ? 'justify-center' : 'justify-between'} ${landscape ? 'py-1' : 'py-4'}`}
      >
        {!live && (
          <Control
            icon="skipBack"
            value={String(skipSeconds)}
            label={t('Back {n} seconds', { n: skipSeconds })}
            compact={compact}
            onPress={() => void history.skip(false)}
          />
        )}
        {live ? null : chapters.length > 0 ? (
          <Control
            icon="previous"
            label={t('Previous chapter')}
            onPress={previousChapter}
            compact={compact}
          />
        ) : (
          <View className={compact ? 'w-12' : 'w-14'} />
        )}
        <PressScale
          onPress={() => void playPause(state.playing)}
          accessibilityRole="button"
          accessibilityLabel={state.playing ? t('Pause') : t('Play')}
          style={{
            width: playSize,
            height: playSize,
            borderRadius: playSize / 2,
            backgroundColor: colors.amber,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={state.playing ? 'pause' : 'play'} size={32} color={colors.ink} />
        </PressScale>
        {live ? null : chapters.length > 0 ? (
          <Control icon="next" label={t('Next chapter')} onPress={nextChapter} compact={compact} />
        ) : (
          <View className={compact ? 'w-12' : 'w-14'} />
        )}
        {!live && (
          <Control
            icon="skipForward"
            value={String(skipSeconds)}
            label={t('Forward {n} seconds', { n: skipSeconds })}
            compact={compact}
            onPress={() => void history.skip(true)}
          />
        )}
      </View>

      {state.waitingForCall && (
        <Text className="pb-2 text-center text-detail text-amber">
          {t('Starts when the call ends')}
        </Text>
      )}
      {state.preparingUntil !== null && <PreparingLine until={state.preparingUntil} />}
      {state.error !== null && (
        <Text
          accessibilityLiveRegion="assertive"
          className="pb-2 text-center text-detail text-danger"
        >
          {state.error}
        </Text>
      )}
      {localNetworkCause !== null && bookId !== null && (
        <View className="items-center gap-2 pb-2">
          <Text className="text-center text-detail text-soft">{localNetworkCause}</Text>
          <TextButton
            text={t('Allow')}
            onPress={() =>
              void askLocalNetwork(true).then(async (ok) => {
                if (ok) await reloadBook(bookId, true);
              })
            }
          />
        </View>
      )}

      <ToolRow
        // A second row would start below a flip phone's screen, half open on a table.
        oneRow={coverless}
        tools={(
          [
            {
              key: 'speed',
              icon: 'speed',
              label: `${Number(state.speed.toFixed(2))}×`,
              spoken: t('Speed, {speed}×', { speed: Number(state.speed.toFixed(2)) }),
              // In the row while it is not the usual speed, so a changed one stays in sight.
              shown: Math.abs(state.speed - 1) > 0.001,
              onPress: () => setSheet('speed'),
            },
            {
              key: 'sound',
              icon: 'sound',
              label: t('Sound'),
              active: sound.active,
              shown: sound.active,
              onPress: () => setSheet('sound'),
            },
            {
              key: 'sleep',
              icon: 'moon',
              label: timer === null ? t('Sleep timer') : `${timerPrefix}${formatClock(timer)}`,
              // The time alone doesn't say what counts down.
              spoken:
                timer === null
                  ? t('Sleep timer')
                  : t('Sleep timer, {time} left', { time: `${timerPrefix}${formatClock(timer)}` }),
              active: timer !== null,
              shown: true,
              onPress: () => setSheet('sleep'),
            },
            // Every book: one without chapters can have them found or added by hand (M85).
            {
              key: 'chapters',
              icon: 'chapters',
              label: t('Chapters'),
              shown: true,
              onPress: () => setSheet('chapters'),
            },
            ...(hasTranscript
              ? [
                  {
                    key: 'transcript',
                    icon: 'transcript' as const,
                    label: t('Transcript'),
                    onPress: () => router.push('/transcript'),
                  },
                ]
              : []),
            ...(soundbites.length > 0
              ? [
                  {
                    key: 'soundbites',
                    icon: 'soundbite' as const,
                    label: t('Soundbites'),
                    onPress: () => setSheet('soundbites'),
                  },
                ]
              : []),
            {
              key: 'history',
              icon: 'history',
              label: t('History'),
              onPress: () => setSheet('history'),
            },
            {
              key: 'bookmarks',
              icon: 'bookmark',
              label:
                bookmarks.length === 1
                  ? t('1 bookmark')
                  : t('{n} bookmarks', { n: bookmarks.length }),
              shown: true,
              onPress: () => setSheet('bookmarks'),
            },
            ...(CASTING_SUPPORTED && castAvailable
              ? [
                  {
                    key: 'cast',
                    icon: 'cast' as const,
                    label: casting.device?.name ?? t('Cast'),
                    active: casting.device !== null,
                    shown: true,
                    onPress: () => setSheet('cast'),
                  },
                ]
              : []),
          ] satisfies (ToolProps & { key: string })[]
        ).filter((tool) => !live || LIVE_TOOLS.has(tool.key))}
      />
    </>
  );

  return (
    <View className="flex-1 bg-night">
      {/* Scrolls only when large text no longer fits on the screen. */}
      <ScrollView
        scrollEnabled={!scrubbing}
        className="flex-1 bg-night"
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: top + 4,
          paddingBottom: insets.bottom + 12,
          paddingHorizontal: 24 + (landscape ? Math.max(insets.left, insets.right) : 0),
        }}
      >
        {landscape ? (
          <View className="flex-1 flex-row items-center gap-8">
            {/* Half open on a table the controls get what the cover leaves. */}
            <View className={`items-center justify-center ${below === undefined ? 'flex-1' : ''}`}>
              {cover}
            </View>
            <View className="flex-1 justify-center">
              {header}
              {details}
            </View>
          </View>
        ) : (
          <>
            <View onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>{header}</View>
            {coverless ? (
              <View className="flex-1" />
            ) : (
              <View className="flex-1 items-center justify-center py-4">{cover}</View>
            )}
            <View onLayout={(e) => setDetailsHeight(e.nativeEvent.layout.height)}>{details}</View>
          </>
        )}

        <ChaptersSheet
          visible={sheet === 'chapters'}
          chapters={chapters}
          current={current}
          onPick={(startMs) => {
            seek(startMs, 'chapter');
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
          silences={{
            found: detail.foundChapters,
            canFind,
            scan: scans.get(bookId),
            onFind: () => void findChapters(bookId),
            onStop: () => void stopFindingChapters(bookId),
            onRemove: () => {
              removeFoundChapters(db, bookId);
              refresh();
              void reloadBook(bookId, false).catch(() => {});
            },
          }}
          own={{
            own: detail.ownChapters,
            onEdit: () => {
              setSheet(null);
              router.push({ pathname: '/chapters', params: { book: bookId } });
            },
            onReset: () =>
              showAlert(
                t('Back to the book’s chapters?'),
                t('Your own chapters for this book go, on your other devices too.'),
                [
                  { text: t('Cancel'), style: 'cancel' },
                  {
                    text: t('Reset'),
                    style: 'destructive',
                    onPress: () => {
                      resetOwnChapters(db, profileId, bookId, Date.now());
                      refresh();
                      void updateChapters(bookId).catch(() => {});
                    },
                  },
                ],
              ),
          }}
        />
        <BookmarksSheet
          visible={sheet === 'bookmarks'}
          bookmarks={bookmarks}
          onPick={(b) => {
            seek(b.bookPositionMs);
            setSheet(null);
          }}
          onDelete={(id) => {
            deleteBookmark(db, profileId, id);
            refresh();
          }}
          onSaveNote={(id, text) => {
            setBookmarkNote(db, profileId, id, text, Date.now());
            refresh();
          }}
          canShare={canShare}
          onShare={(b) => void sharePlace(bookId, b.bookPositionMs)}
          onShareHere={() => void sharePlace(bookId, position)}
          onShareClip={() =>
            void sharePlace(bookId, Math.max(0, position - CLIP_BACK_MS), Math.max(1_000, position))
          }
          onClose={() => setSheet(null)}
        />
        <CastSheet visible={sheet === 'cast'} bookId={bookId} onClose={() => setSheet(null)} />
        <HistorySheet
          visible={sheet === 'history'}
          bookId={bookId}
          onPick={(at) => {
            seek(at);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
        <SoundbitesSheet
          visible={sheet === 'soundbites'}
          soundbites={soundbites}
          onPlay={(s) => {
            setSheet(null);
            void playClip(bookId, s.startMs, s.startMs + s.durationMs);
          }}
          onClose={() => setSheet(null)}
        />
        <Sheet visible={sheet === 'speed'} title={t('Speed')} onClose={() => setSheet(null)}>
          <View className="flex-row flex-wrap gap-2 pb-2">
            {SPEED_STEPS.map((s) => (
              <Chip key={s} label={`${s}×`} onPress={() => changeSpeed(s)} />
            ))}
          </View>
        </Sheet>
        <Sheet
          visible={sheet === 'sleep'}
          title={t('Sleep timer')}
          icon="moon"
          onClose={() => setSheet(null)}
        >
          {timer !== null && (
            <Text className="pb-3 text-amber">
              {state.sleepTimerMode === 'chapter'
                ? t('Stops at the end of this chapter, in {time}', { time: formatClock(timer) })
                : state.sleepTimerMode === 'episode'
                  ? t('Stops at the end of this episode, in {time}', { time: formatClock(timer) })
                  : t('Stops in {time}', { time: formatClock(timer) })}
            </Text>
          )}
          <View className="gap-1 pb-2">
            {SLEEP_MINUTES.map((m) => (
              <SleepOption
                key={m}
                label={t('{n} minutes', { n: m })}
                onPress={() => {
                  void history.timer(() => audio.startSleepTimer(m));
                  setSheet(null);
                }}
              />
            ))}
            {!live && (
              <SleepOption
                label={endMode === 'episode' ? t('End of episode') : t('End of chapter')}
                active={state.sleepTimerMode === endMode}
                onPress={() => {
                  void history.timer(() => audio.startSleepTimerAtEnd(endMode));
                  setSheet(null);
                }}
              />
            )}
            {timer !== null && (
              <View className="mt-2 border-t border-line pt-2">
                <SleepOption
                  label={t('Turn off')}
                  muted
                  onPress={() => {
                    void history.timer(audio.cancelSleepTimer);
                    setSheet(null);
                  }}
                />
              </View>
            )}
          </View>
          {Platform.OS === 'android' && shakeToExtend && (
            <Text className="pb-2 text-detail text-muted">
              {t('In the last five minutes, shake the phone for ten more.')}
            </Text>
          )}
        </Sheet>
        <Sheet visible={sheet === 'jump'} title={t('Jump to')} onClose={() => setSheet(null)}>
          <View className="gap-3 pb-2">
            <View className="flex-row flex-wrap gap-2">
              {[-5, -1, 1, 5].map((minutes) => (
                <Chip
                  key={minutes}
                  label={`${minutes > 0 ? '+' : '−'}${t('{n} min', { n: Math.abs(minutes) })}`}
                  onPress={() => jump(position + minutes * 60_000)}
                />
              ))}
            </View>
            <Text className="text-detail text-muted">
              {detail.book.source === 'feed'
                ? t(
                    'Now at {time} in the episode. Type a time to go there, such as 2:14:30, 14:30 or 90 (minutes).',
                    { time: formatClock(position) },
                  )
                : t(
                    'Now at {time} in the book. Type a time to go there, such as 2:14:30, 14:30 or 90 (minutes).',
                    { time: formatClock(position) },
                  )}
            </Text>
            <View className="flex-row gap-2">
              <TextField
                value={jumpText}
                onChangeText={setJumpText}
                onSubmitEditing={() => jumpTarget !== null && jump(jumpTarget)}
                placeholder="2:14:30"
                accessibilityLabel={t('Time to jump to')}
                keyboardType="numbers-and-punctuation"
                returnKeyType="go"
                autoFocus
                className="flex-1"
              />
              <Button
                size="sm"
                text={t('Go')}
                disabled={jumpTarget === null}
                onPress={() => jumpTarget !== null && jump(jumpTarget)}
              />
            </View>
          </View>
        </Sheet>
        <SoundSheet
          visible={sheet === 'sound'}
          bookId={bookId}
          sound={sound}
          onClose={() => setSheet(null)}
        />
        <Sheet visible={sheet === 'note'} title={t('Bookmark saved')} onClose={saveNote}>
          <TextField
            value={note}
            onChangeText={setNote}
            placeholder={t('Add a note (optional)')}
            accessibilityLabel={t('Note')}
            autoFocus
            onSubmitEditing={saveNote}
          />
          <View className="flex-row justify-end gap-2 py-3">
            <Chip label={t('Done')} onPress={saveNote} />
          </View>
        </Sheet>
      </ScrollView>
      <UndoBar notice={undo} onDone={clearUndo} bottom={insets.bottom} />
    </View>
  );
}
