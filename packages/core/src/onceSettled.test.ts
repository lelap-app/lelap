// Work that waits until the changes asking for it have settled.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { onceSettled } from './onceSettled';

describe('onceSettled', () => {
  const run = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    run.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  const make = () => onceSettled(run, { quietMs: 2_000, atMostMs: 10_000 });

  it('runs once after several changes', () => {
    const work = make();
    for (let i = 0; i < 4; i++) {
      work.ask();
      vi.advanceTimersByTime(500);
    }
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_500);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs again for a change after it ran', () => {
    const work = make();
    work.ask();
    vi.advanceTimersByTime(2_000);
    work.ask();
    vi.advanceTimersByTime(2_000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('waits no longer than the most while changes keep coming', () => {
    const work = make();
    for (let i = 0; i < 11; i++) {
      work.ask();
      vi.advanceTimersByTime(1_000);
    }
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs at once when flushed, and only when something waits', () => {
    const work = make();
    work.flush();
    expect(run).not.toHaveBeenCalled();
    work.ask();
    work.flush();
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('forgets what waits when the work was done another way', () => {
    const work = make();
    work.ask();
    work.cancel();
    vi.advanceTimersByTime(60_000);
    expect(run).not.toHaveBeenCalled();
    work.ask();
    vi.advanceTimersByTime(2_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
