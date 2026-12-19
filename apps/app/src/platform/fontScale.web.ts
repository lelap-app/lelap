// How much larger than usual the listener wants text: on the web the browser's default text size
// (M83). react-native-web always answers 1.
import { fontScaleOf } from '@lelap/core';
import { useSyncExternalStore } from 'react';

// The stylesheet (metro/webTextSize.js) keeps the page's own size within the range we lay out
// for, so text and layout read the same number.
const read = () => fontScaleOf(getComputedStyle(document.documentElement).fontSize);

let scale: number | null = null;
const listeners = new Set<() => void>();

// No event says that the setting changed while the page is open, but a box 1rem wide changes size.
function watch(): void {
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;visibility:hidden;width:1rem;height:0';
  document.body.appendChild(probe);
  new ResizeObserver(() => {
    const next = read();
    if (next === scale) return;
    scale = next;
    for (const listener of listeners) listener();
  }).observe(probe);
}

let watching = false;
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!watching) {
    watching = true;
    watch();
  }
  return () => listeners.delete(listener);
}

export const useFontScale = (): number =>
  useSyncExternalStore(
    subscribe,
    () => (scale ??= read()),
    () => 1,
  );
