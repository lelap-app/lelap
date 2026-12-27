// Heavy work that several changes in a row ask for, done once they have settled.

/**
 * Runs `run` once the changes that [ask] for it have been quiet for `quietMs`, and never later than
 * `atMostMs` after the first. [flush] runs what waits now, before a moment that may be the last;
 * [cancel] forgets it, when the work was just done another way.
 */
export function onceSettled(
  run: () => void,
  { quietMs, atMostMs }: { quietMs: number; atMostMs: number },
): { ask: () => void; flush: () => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let firstAt = 0;
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const flush = () => {
    if (!timer) return;
    cancel();
    run();
  };
  const ask = () => {
    const now = Date.now();
    if (!timer) firstAt = now;
    cancel();
    timer = setTimeout(flush, Math.min(quietMs, Math.max(0, firstAt + atMostMs - now)));
  };
  return { ask, flush, cancel };
}
