// The player's scrubber: seeking with marks, snapping and fine scrubbing.
import { SCRUB_RATE_LABELS, scrubRate, sliderKey, snapTo, zoomWindow } from '@lelap/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, Text, Vibration, View } from 'react-native';

import { hint } from '../a11y';
import { t } from '../i18n';
import { formatClock } from '../format';

const THUMB = 16;
const THUMB_DRAGGING = 24;
// After release, keep showing the drop point until the player reports the new position.
const SETTLE_MS = 800;
// Marks pull the playhead from this many points away.
const SNAP_POINTS = 10;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
// Swiping up or down with TalkBack moves a twentieth of the range, as Android's own seek bars do.
const STEP = 0.05;
// A time line runs left to right in every language, so the bar and its times are not mirrored.
const LTR = { direction: 'ltr' } as const;

export type ScrubMark = {
  /** Offset into the range, in ms. */
  atMs: number;
  /** Bookmarks show as amber dots; chapter starts as small ticks. */
  kind: 'bookmark' | 'chapter';
};

/**
 * Progress over a range of the book (the chapter, or the whole book). Tap to jump; drag the
 * playhead to scrub with a live time, and the seek happens once, on release. Moving the finger up
 * away from the bar slows the playhead down for fine positioning; near a mark it snaps to it.
 * A long press on the time zooms the bar to ten minutes around the playhead (M80); on the web, Z
 * does the same while the bar has focus (M105).
 */
export function Scrubber({
  elapsedMs,
  lengthMs,
  middle,
  marks = [],
  onSeek,
  onPressElapsed,
  onPressMiddle,
  onDragChange,
}: {
  elapsedMs: number;
  lengthMs: number;
  /** A note between the two times, such as progress in the whole book. */
  middle?: string | undefined;
  marks?: ScrubMark[];
  /** Offset into the range, in ms. */
  onSeek: (offsetMs: number) => void;
  /** Tapping the elapsed time, such as to type a time to jump to. */
  onPressElapsed?: (() => void) | undefined;
  /** Tapping the note in the middle, such as to switch between chapter and book. */
  onPressMiddle?: (() => void) | undefined;
  /** A drag starts or ends, so a scrolling parent can hold still meanwhile. */
  onDragChange?: ((dragging: boolean) => void) | undefined;
}) {
  const [width, setWidth] = useState(1);
  const [held, setHeld] = useState<{
    ratio: number;
    dragging: boolean;
    rate: number;
    snapped: boolean;
  } | null>(null);
  // The part of the range the bar shows while zoomed, in ms from the range's start.
  const [zoom, setZoom] = useState<{ startMs: number; endMs: number } | null>(null);
  const widthRef = useRef(1);
  const drag = useRef({ ratio: 0, lastDx: 0, snapped: false });
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const windowStart = zoom?.startMs ?? 0;
  const windowLength = zoom ? zoom.endMs - zoom.startMs : lengthMs;
  // Marks as offsets into what the bar shows.
  const shown = zoom
    ? marks
        .filter((m) => m.atMs >= zoom.startMs && m.atMs <= zoom.endMs)
        .map((m) => ({ ...m, atMs: m.atMs - zoom.startMs }))
    : marks;
  const latest = useRef({ windowStart, windowLength, onSeek, shown, onDragChange });
  latest.current = { windowStart, windowLength, onSeek, shown, onDragChange };

  // Playing out of the zoomed part moves it along; a range too short to zoom ends it.
  useEffect(() => {
    if (!zoom || held) return;
    // Clamped, so a playhead outside the range can't move the zoomed part on every render.
    const now = Math.min(Math.max(0, elapsedMs), lengthMs);
    if (now < zoom.startMs || now > zoom.endMs || zoom.endMs > lengthMs) {
      setZoom(zoomWindow(now, lengthMs));
    }
  }, [zoom, held, elapsedMs, lengthMs]);

  const responder = useMemo(() => {
    // Where the finger points, slowed down by its distance from the bar, then pulled to a mark.
    const follow = (dx: number, dy: number) => {
      const rate = scrubRate(dy);
      const state = drag.current;
      state.ratio = clamp(state.ratio + ((dx - state.lastDx) * rate) / widthRef.current);
      state.lastDx = dx;
      const { windowLength: length, shown: list } = latest.current;
      const tolerance = (SNAP_POINTS / widthRef.current) * length * rate;
      const snap = snapTo(
        state.ratio * length,
        list.map((m) => m.atMs),
        tolerance,
      );
      const snapped = snap !== null;
      if (snapped && !state.snapped && Platform.OS !== 'web') Vibration.vibrate(8);
      state.snapped = snapped;
      return { ratio: snapped ? snap / Math.max(1, length) : state.ratio, rate, snapped };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        latest.current.onDragChange?.(true);
        if (settle.current) clearTimeout(settle.current);
        drag.current = {
          ratio: clamp(e.nativeEvent.locationX / widthRef.current),
          lastDx: 0,
          snapped: false,
        };
        setHeld({ ...follow(0, 0), dragging: true });
      },
      onPanResponderMove: (_, g) => setHeld({ ...follow(g.dx, g.dy), dragging: true }),
      onPanResponderRelease: (_, g) => {
        latest.current.onDragChange?.(false);
        const { ratio } = follow(g.dx, g.dy);
        const { windowStart: start, windowLength: length } = latest.current;
        latest.current.onSeek(start + ratio * length);
        setHeld({ ratio, dragging: false, rate: 1, snapped: false });
        settle.current = setTimeout(() => setHeld(null), SETTLE_MS);
      },
      onPanResponderTerminate: () => {
        latest.current.onDragChange?.(false);
        setHeld(null);
      },
    });
  }, []);

  const ratio = held ? held.ratio : clamp((elapsedMs - windowStart) / Math.max(1, windowLength));
  const thumb = held?.dragging ? THUMB_DRAGGING : THUMB;
  const length = Math.max(1, windowLength);
  // The time under the playhead, in the whole range.
  const at = windowStart + ratio * windowLength;
  const toggleZoom = () => {
    // A drop still held is a point on the old bar.
    if (settle.current) clearTimeout(settle.current);
    setHeld(null);
    if (zoom) return setZoom(null);
    const next = zoomWindow(elapsedMs, lengthMs);
    if (next && Platform.OS !== 'web') Vibration.vibrate(8);
    setZoom(next);
  };

  // On the web the bar takes focus, and the arrows, Page Up and Down, Home and End move it.
  // react-native-web passes both to the element; React Native's types don't know them.
  const keys: object =
    Platform.OS === 'web'
      ? {
          tabIndex: 0,
          onKeyDown: (event: {
            key: string;
            ctrlKey: boolean;
            metaKey: boolean;
            altKey: boolean;
            preventDefault: () => void;
          }) => {
            // Alt+← and ⌘← stay the browser's.
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            // The keyboard's long press: Z zooms in or out, as listed under ?.
            if (event.key === 'z' || event.key === 'Z') {
              event.preventDefault();
              toggleZoom();
              return;
            }
            const next = sliderKey(event.key, ratio, STEP);
            if (next === null) return;
            event.preventDefault();
            // Held like a drop after a drag, so quick presses add up before the player catches up.
            if (settle.current) clearTimeout(settle.current);
            setHeld({ ratio: next, dragging: false, rate: 1, snapped: false });
            settle.current = setTimeout(() => setHeld(null), SETTLE_MS);
            onSeek(windowStart + next * windowLength);
          },
        }
      : {};

  return (
    <View className="gap-1">
      {zoom && (
        <Pressable
          onPress={() => setZoom(null)}
          accessibilityRole="button"
          {...hint(t('Shows the whole bar again'))}
          className="min-h-12 items-center justify-center"
        >
          <Text className="text-center text-caption font-semibold text-amber">
            {t('Zoomed in: {start} to {end}', {
              start: formatClock(zoom.startMs),
              end: formatClock(zoom.endMs),
            })}
          </Text>
        </Pressable>
      )}
      {held?.dragging && held.rate < 1 && (
        <Text className="text-center text-caption font-semibold text-amber">
          {t('{rate} scrubbing', { rate: SCRUB_RATE_LABELS[held.rate] ?? '' })}
        </Text>
      )}
      <View
        {...responder.panHandlers}
        onLayout={(e) => {
          widthRef.current = Math.max(1, e.nativeEvent.layout.width);
          setWidth(widthRef.current);
        }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('Position')}
        // The aria- form, as react-native-web ignores accessibilityValue.
        aria-valuemin={0}
        aria-valuemax={Math.round(lengthMs / 1000)}
        aria-valuenow={Math.round(at / 1000)}
        aria-valuetext={t('{time} of {total}', {
          time: formatClock(at),
          total: formatClock(lengthMs),
        })}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const by = e.nativeEvent.actionName === 'increment' ? STEP : -STEP;
          onSeek(windowStart + clamp(ratio + by) * windowLength);
        }}
        {...keys}
        style={LTR}
        className="h-12 justify-center"
      >
        <View pointerEvents="none" className="h-1.5 overflow-hidden rounded-full bg-line">
          <View style={{ width: `${ratio * 100}%` }} className="h-1.5 bg-amber" />
        </View>
        {shown.map((m) =>
          m.kind === 'chapter' ? (
            <View
              key={`c${m.atMs}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                // layout: ltr
                left: (m.atMs / length) * width - 1,
                top: 18,
              }}
              className="h-3 w-0.5 rounded-full bg-muted"
            />
          ) : (
            <View
              key={`b${m.atMs}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                // layout: ltr
                left: (m.atMs / length) * width - 4,
                top: 8,
              }}
              className="h-2 w-2 rounded-full bg-amber"
            />
          ),
        )}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            // layout: ltr
            left: ratio * width - thumb / 2,
            width: thumb,
            height: thumb,
            borderRadius: thumb / 2,
          }}
          className={held?.snapped ? 'bg-amber' : 'bg-paper'}
        />
      </View>
      <View style={LTR} className="flex-row items-center justify-between gap-2">
        <Pressable
          onPress={onPressElapsed}
          onLongPress={toggleZoom}
          accessibilityRole="button"
          // The web names a button by its text alone, and “12:34” says nothing (M149).
          accessibilityLabel={t('{time} played', { time: formatClock(at) })}
          className="min-h-12 min-w-12 justify-center"
          {...hint(
            onPressElapsed
              ? t('Jump to a time. Long-press to zoom the bar in or out.')
              : t('Long-press to zoom the bar in or out.'),
          )}
        >
          <Text
            className={`text-detail ${held?.dragging ? 'font-semibold text-amber' : 'text-muted'} ${onPressElapsed ? 'underline' : ''}`}
          >
            {formatClock(at)}
          </Text>
        </Pressable>
        {middle !== undefined && (
          <Pressable
            onPress={onPressMiddle}
            disabled={!onPressMiddle}
            accessibilityRole={onPressMiddle ? 'button' : 'text'}
            accessibilityLabel={middle}
            className="min-h-12 min-w-0 shrink items-center justify-center"
          >
            {/* Wraps between the two times when the text is large. */}
            <Text className="text-center text-caption text-muted">{middle}</Text>
          </Pressable>
        )}
        <Text
          accessibilityLabel={t('{time} left', { time: formatClock(lengthMs - at) })}
          className="text-detail text-muted"
        >
          -{formatClock(lengthMs - at)}
        </Text>
      </View>
    </View>
  );
}
