import { describe, expect, it } from 'vitest';

import { createTestDb } from '../test/db';
import { DEFAULT_PROFILE_ID as ME } from './profiles';
import { settings } from './schema';
import { getSettings, setSetting } from './settings';

describe('settings', () => {
  it('starts with the defaults', () => {
    expect(getSettings(createTestDb(), ME)).toEqual({
      duckOnInterruption: true,
      duckPercent: 20,
      skipIntervalMs: 30_000,
      smartRewind: true,
      mono: false,
      voiceEq: false,
      skipSilence: false,
      evenLoudness: false,
      volumeBoost: false,
      downloadOnWifiOnly: true,
      downloadWhileChargingOnly: false,
      betaUpdates: false,
      otaUpdates: true,
      yearlyGoalBooks: 0,
      bedtimeTimer: false,
      bedtimeStart: 1320,
      bedtimeEnd: 120,
      bedtimeChapter: false,
      bedtimeMinutes: 30,
      bedtimeVolume: 100,
      shakeToExtend: true,
      headphoneBattery: false,
      carModeOffer: false,
      homeSuggestions: true,
      badgesOnCovers: true,
      libraryFinishedOpen: false,
      libraryAbandonedOpen: false,
      playerPaneWidth: null,
      detailPaneWidth: null,
      language: 'en',
      theme: 'night',
      accent: 'amber',
      customTheme: null,
      streamFormats: [],
      streamLanguages: null,
      showPreparingStreams: true,
      castGroups: [],
    });
  });

  it('keeps a written value', () => {
    const db = createTestDb();
    setSetting(db, ME, 'skipIntervalMs', 15_000, 1);
    setSetting(db, ME, 'skipIntervalMs', 45_000, 2);
    expect(getSettings(db, ME).skipIntervalMs).toBe(45_000);
  });

  it('takes any language code, so a new catalog needs no change here', () => {
    const db = createTestDb();
    setSetting(db, ME, 'language', 'pt-BR', 1);
    expect(getSettings(db, ME).language).toBe('pt-BR');
    const corrupt = createTestDb();
    corrupt
      .insert(settings)
      .values({ profileId: ME, key: 'language', value: '"Bahasa Melayu"', updatedAt: 1 })
      .run();
    expect(getSettings(corrupt, ME).language).toBe('en');
  });

  it('reads the old call switch as a mode with the old 20 % level', () => {
    const on = createTestDb();
    on.insert(settings)
      .values({ profileId: ME, key: 'duckOnInterruption', value: 'true', updatedAt: 1 })
      .run();
    expect(getSettings(on, ME)).toMatchObject({ duckOnInterruption: true, duckPercent: 20 });
    const off = createTestDb();
    off
      .insert(settings)
      .values({ profileId: ME, key: 'duckOnInterruption', value: 'false', updatedAt: 1 })
      .run();
    expect(getSettings(off, ME)).toMatchObject({ duckOnInterruption: false, duckPercent: 20 });
  });

  it('keeps the duck level apart from the mode, so pausing for a while keeps it', () => {
    const db = createTestDb();
    setSetting(db, ME, 'duckPercent', 60, 1);
    setSetting(db, ME, 'duckOnInterruption', false, 2);
    setSetting(db, ME, 'duckOnInterruption', true, 3);
    expect(getSettings(db, ME).duckPercent).toBe(60);
  });

  it('takes duck levels from 20 to 100 % in steps of 10 only', () => {
    expect(() => setSetting(createTestDb(), ME, 'duckPercent', 10, 1)).toThrow();
    expect(() => setSetting(createTestDb(), ME, 'duckPercent', 25, 1)).toThrow();
    for (const value of ['0.2', '110', '"60"']) {
      const db = createTestDb();
      db.insert(settings).values({ profileId: ME, key: 'duckPercent', value, updatedAt: 1 }).run();
      expect(getSettings(db, ME).duckPercent).toBe(20);
    }
  });

  it('falls back to the default for a corrupt value', () => {
    const db = createTestDb();
    db.insert(settings)
      .values({ profileId: ME, key: 'smartRewind', value: '"yes"', updatedAt: 1 })
      .run();
    expect(getSettings(db, ME).smartRewind).toBe(true);
  });

  it('ignores stored keys that only the prototype knows (M2 review)', () => {
    const db = createTestDb();
    for (const key of ['toString', '__proto__', 'constructor', 'hasOwnProperty'])
      db.insert(settings).values({ profileId: ME, key, value: '{"a":1}', updatedAt: 1 }).run();
    const read = getSettings(db, ME);
    expect(read).toEqual(getSettings(createTestDb(), ME));
    expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
    expect(Object.hasOwn(read, 'toString')).toBe(false);
  });
});
