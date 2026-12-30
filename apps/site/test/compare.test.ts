// The comparison's data: every app answers every row, and every answer about another app has a source.
import { describe, expect, it } from 'vitest';

import { APP_IDS, APPS, CHECKED, FITS, GROUPS } from '../src/compare';

const rows = GROUPS.flatMap((g) => g.rows);
const day = /^\d{4}-\d{2}-\d{2}$/;

describe('compare', () => {
  it('has a real first and last day of reading', () => {
    for (const date of [CHECKED.from, CHECKED.to]) {
      expect(date).toMatch(day);
      expect(new Date(date).toISOString().slice(0, 10)).toBe(date);
    }
    expect(CHECKED.from <= CHECKED.to).toBe(true);
  });

  it('names each row once', () => {
    const labels = rows.map((r) => r.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it.each(rows.map((r) => [r.label, r] as const))('%s is answered for every app', (_, row) => {
    expect(Object.keys(row.answers).sort()).toEqual([...APP_IDS].sort());
    for (const id of APP_IDS) {
      const answer = row.answers[id];
      // An empty note would leave a blank cell, or a blank line under the tick.
      if ('note' in answer && answer.note !== undefined)
        expect(answer.note.trim(), id).not.toBe('');
      // We can always answer for our own app.
      if (id === 'lelap') expect(answer.is).not.toBe('unknown');
    }
  });

  it('gives a source for every other app', () => {
    for (const id of APP_IDS) {
      if (id !== 'lelap') expect(APPS[id].sources.length, id).toBeGreaterThan(0);
      for (const source of APPS[id].sources) {
        expect(new URL(source.url).protocol).toBe('https:');
        expect(source.label.trim()).not.toBe('');
      }
    }
  });

  it('says openly what Lelap lacks', () => {
    const lelap = (label: string) => rows.find((r) => r.label === label)?.answers.lelap.is;
    expect(lelap('iPhone app')).toBe('no');
    expect(lelap('Reads ebooks')).toBe('no');
  });

  it('suggests each app for something', () => {
    expect(new Set(FITS.map((f) => f.app))).toEqual(new Set(APP_IDS));
  });
});
