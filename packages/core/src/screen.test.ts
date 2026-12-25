import { describe, expect, it } from 'vitest';

import {
  clampPane,
  coverOnTable,
  columnsFor,
  DIVIDER_WIDTH,
  dragStep,
  type Fold,
  foldLayout,
  sideOfFold,
  tabLabelScale,
  toolsInOneRow,
  fontScaleOf,
  insetsBeside,
  isWide,
  type KeyPress,
  PANE_LIMITS,
  paneWidths,
  playerPaneWidth,
  RAIL_WIDTH,
  readDrag,
  writeDrag,
  shortcutFor,
  sliderKey,
  stepSpeed,
  playerButtons,
  zoneAt,
} from './screen';

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  target: 'other',
  ...extra,
});

describe('isWide', () => {
  it('keeps phones on one pane, upright or sideways', () => {
    expect(isWide(412, 915)).toBe(false);
    expect(isWide(915, 412)).toBe(false);
  });

  it('gives tablets and laptops two panes', () => {
    expect(isWide(800, 1280)).toBe(true);
    expect(isWide(1280, 800)).toBe(true);
    expect(isWide(1440, 900)).toBe(true);
  });

  it('keeps a narrow browser window on one pane', () => {
    expect(isWide(600, 900)).toBe(false);
  });
});

describe('playerPaneWidth', () => {
  it('stays between 340 and 440 points', () => {
    expect(playerPaneWidth(800)).toBe(340);
    expect(playerPaneWidth(1100)).toBe(396);
    expect(playerPaneWidth(1920)).toBe(440);
  });
});

describe('stepSpeed', () => {
  it('moves one step', () => {
    expect(stepSpeed(1, true)).toBe(1.1);
    expect(stepSpeed(1.25, false)).toBe(1.1);
    expect(stepSpeed(1, false)).toBe(0.9);
  });

  it('finds the nearest step from a speed between them', () => {
    expect(stepSpeed(1.3, true)).toBe(1.5);
    expect(stepSpeed(1.3, false)).toBe(1.25);
  });

  it('stops at the ends', () => {
    expect(stepSpeed(2, true)).toBe(2);
    expect(stepSpeed(0.8, false)).toBe(0.8);
  });

  it('never steps the wrong way from outside the steps', () => {
    expect(stepSpeed(0.5, false)).toBe(0.5);
    expect(stepSpeed(0.5, true)).toBe(0.8);
    expect(stepSpeed(3.5, true)).toBe(3.5);
    // 2.5× and 3× are no longer steps; a book saved at either steps down to 2×.
    expect(stepSpeed(3, false)).toBe(2);
    expect(stepSpeed(2.5, false)).toBe(2);
  });
});

describe('shortcutFor', () => {
  it('maps the keys', () => {
    expect(shortcutFor(press(' '))).toBe('playPause');
    expect(shortcutFor(press('k'))).toBe('playPause');
    expect(shortcutFor(press('ArrowLeft'))).toBe('back');
    expect(shortcutFor(press('L'))).toBe('forward');
    expect(shortcutFor(press('<'))).toBe('slower');
    expect(shortcutFor(press('>'))).toBe('faster');
    expect(shortcutFor(press('/'))).toBe('search');
    expect(shortcutFor(press('?'))).toBe('help');
    expect(shortcutFor(press('p'))).toBe('previousChapter');
    expect(shortcutFor(press('N'))).toBe('nextChapter');
    expect(shortcutFor(press('b'))).toBe('bookmark');
    expect(shortcutFor(press('1'))).toBe('home');
    expect(shortcutFor(press('3'))).toBe('search');
    expect(shortcutFor(press('5'))).toBe('library');
    expect(shortcutFor(press('x'))).toBeNull();
  });

  it('leaves every key to a text field', () => {
    expect(shortcutFor(press('k', { target: 'text' }))).toBeNull();
    expect(shortcutFor(press('/', { target: 'text' }))).toBeNull();
  });

  it('leaves browser shortcuts alone', () => {
    expect(shortcutFor(press('l', { ctrlKey: true }))).toBeNull();
    expect(shortcutFor(press('ArrowLeft', { altKey: true }))).toBeNull();
    expect(shortcutFor(press('k', { metaKey: true }))).toBeNull();
  });

  it('lets a focused button take Space and a slider take the arrows', () => {
    expect(shortcutFor(press(' ', { target: 'button' }))).toBeNull();
    expect(shortcutFor(press('k', { target: 'button' }))).toBe('playPause');
    expect(shortcutFor(press('ArrowRight', { target: 'slider' }))).toBeNull();
    expect(shortcutFor(press(' ', { target: 'slider' }))).toBeNull();
    expect(shortcutFor(press('l', { target: 'slider' }))).toBe('forward');
  });
});

describe('sliderKey', () => {
  it('moves a step with the arrows and four with Page Up and Page Down', () => {
    expect(sliderKey('ArrowRight', 0.5, 0.05)).toBeCloseTo(0.55);
    expect(sliderKey('ArrowUp', 0.5, 0.05)).toBeCloseTo(0.55);
    expect(sliderKey('ArrowLeft', 0.5, 0.05)).toBeCloseTo(0.45);
    expect(sliderKey('ArrowDown', 0.5, 0.05)).toBeCloseTo(0.45);
    expect(sliderKey('PageUp', 0.5, 0.05)).toBeCloseTo(0.7);
    expect(sliderKey('PageDown', 0.5, 0.05)).toBeCloseTo(0.3);
  });

  it('goes to either end with Home and End, and stays within them', () => {
    expect(sliderKey('Home', 0.5, 0.05)).toBe(0);
    expect(sliderKey('End', 0.5, 0.05)).toBe(1);
    expect(sliderKey('ArrowRight', 0.98, 0.05)).toBe(1);
    expect(sliderKey('PageDown', 0.1, 0.05)).toBe(0);
  });

  it('leaves other keys alone', () => {
    expect(sliderKey(' ', 0.5, 0.05)).toBeNull();
    expect(sliderKey('k', 0.5, 0.05)).toBeNull();
  });
});

describe('columnsFor', () => {
  it('gives phones one column and laptops two', () => {
    expect(columnsFor(412, 915)).toBe(1);
    expect(columnsFor(768, 1024)).toBe(2);
    expect(columnsFor(1280, 800)).toBe(2);
  });

  it('adds a third column on very wide windows', () => {
    expect(columnsFor(1400, 900)).toBe(3);
    expect(columnsFor(1920, 1080)).toBe(3);
  });

  it('keeps a wide but short window on one', () => {
    expect(columnsFor(1920, 400)).toBe(1);
  });
});

describe('paneWidths', () => {
  const none = { player: null, detail: null };

  it('keeps the default player width with two columns', () => {
    expect(paneWidths(1280, 2, none)).toEqual({ player: playerPaneWidth(1280), detail: 0 });
    expect(paneWidths(768, 2, none).player).toBe(340);
  });

  it('shares the rest between the list and the page with three', () => {
    // 1920 − 96 for the rail − 24 for two dividers − 440 for the player: half for the page.
    expect(paneWidths(1920, 3, none)).toEqual({ player: 440, detail: 680 });
  });

  it('keeps a dragged width within the limits', () => {
    expect(paneWidths(1920, 3, { player: 9999, detail: 10 })).toEqual({
      player: PANE_LIMITS.player.max,
      detail: PANE_LIMITS.detail.min,
    });
  });

  it('narrows the page, then the player, to keep the list readable', () => {
    const { player, detail } = paneWidths(1400, 3, { player: 560, detail: 760 });
    expect(player).toBe(560);
    expect(detail).toBe(1400 - RAIL_WIDTH - 2 * DIVIDER_WIDTH - 560 - PANE_LIMITS.list);
    expect(paneWidths(768, 2, { player: 560, detail: null }).player).toBe(
      768 - RAIL_WIDTH - DIVIDER_WIDTH - PANE_LIMITS.list,
    );
    // Never narrower than the player's least, even if the list then has a little less.
    expect(paneWidths(720, 2, { player: 560, detail: null }).player).toBe(PANE_LIMITS.player.min);
  });

  it('has nothing beside a single column', () => {
    expect(paneWidths(400, 1, none)).toEqual({ player: 0, detail: 0 });
  });

  it('rounds a dragged width', () => {
    expect(clampPane('player', 401.6)).toBe(402);
  });
});

describe('foldLayout', () => {
  const fold = (f: Partial<Fold>): Fold => ({
    orientation: 'vertical',
    separating: true,
    start: 420,
    end: 420,
    ...f,
  });

  it('ignores a flat, seamless screen', () => {
    expect(foldLayout(null, 840, 900)).toEqual({ kind: 'none' });
    expect(foldLayout(fold({ separating: false }), 840, 900)).toEqual({ kind: 'none' });
  });

  it('splits a half-open book at the hinge', () => {
    expect(foldLayout(fold({ start: 419.6, end: 440.2 }), 860, 900)).toEqual({
      kind: 'book',
      start: 420,
      end: 440,
      width: 860,
      height: 900,
    });
  });

  it('puts the player below a horizontal hinge on a table', () => {
    expect(foldLayout(fold({ orientation: 'horizontal', start: 440, end: 440 }), 412, 880)).toEqual(
      { kind: 'tabletop', start: 440, end: 440, width: 412, height: 880 },
    );
  });

  it('lays out from the window measured with the hinge', () => {
    // React Native still has the folded window; the hinge came with the unfolded one.
    const ahead = fold({ start: 420, end: 440, window: { width: 860, height: 900 } });
    expect(foldLayout(ahead, 412, 900)).toEqual({
      kind: 'book',
      start: 420,
      end: 440,
      width: 860,
      height: 900,
    });
  });

  it('keeps one pane when a side would be too small', () => {
    expect(foldLayout(fold({ start: 200, end: 200 }), 860, 900)).toEqual({ kind: 'none' });
    expect(foldLayout(fold({ orientation: 'horizontal', start: 700, end: 700 }), 412, 880)).toEqual(
      { kind: 'none' },
    );
  });
});

describe('insetsBeside', () => {
  const insets = { top: 24, right: 0, bottom: 48, left: 0 };
  const sideways = { top: 24, right: 48, bottom: 0, left: 10 };
  const book = { kind: 'book', start: 420, end: 440, width: 860, height: 900 } as const;

  it("keeps the window's insets without a hinge", () => {
    expect(insetsBeside(insets, { kind: 'none' }, 'first')).toBe(insets);
  });

  it("leaves the navigation bar to the half below a tabletop's hinge", () => {
    const tabletop = { ...book, kind: 'tabletop' } as const;
    expect(insetsBeside(insets, tabletop, 'first')).toEqual({ ...insets, bottom: 0 });
    expect(insetsBeside(insets, tabletop, 'second')).toEqual({ ...insets, top: 0 });
  });

  it('gives each side of a book only its outer edges', () => {
    expect(insetsBeside(sideways, book, 'first')).toEqual({ ...sideways, right: 0 });
    expect(insetsBeside(sideways, book, 'second')).toEqual({ ...sideways, left: 0 });
    expect(insetsBeside(sideways, book, 'first', true)).toEqual({ ...sideways, left: 0 });
  });
});

describe('drag to a list', () => {
  it('reads back what it wrote', () => {
    expect(readDrag(writeDrag({ kind: 'episode', id: 'e1' }))).toEqual({
      kind: 'episode',
      id: 'e1',
    });
    expect(readDrag(writeDrag({ kind: 'work', type: 'audiobook', id: 'lv:1' }))).toEqual({
      kind: 'work',
      type: 'audiobook',
      id: 'lv:1',
    });
  });

  it('starts on Android after a short hold, before the menu', () => {
    expect(dragStep(100, 2, 1)).toBe('wait');
    expect(dragStep(300, 2, 1)).toBe('wait');
    expect(dragStep(300, 0, 8)).toBe('drag');
    expect(dragStep(600, 0, 8)).toBe('never');
  });

  it('leaves a press that moved early to the scroll or the swipe, however long it lasts', () => {
    // A finger trembles a little as it lands.
    expect(dragStep(60, 5, 0)).toBe('wait');
    expect(dragStep(100, 20, 0)).toBe('never');
    expect(dragStep(240, 0, -9)).toBe('never');
  });

  it('finds the list under the pointer', () => {
    const zones = [
      { key: 'a', x: 0, y: 100, width: 88, height: 60 },
      { key: 'b', x: 0, y: 160, width: 88, height: 60 },
    ];
    expect(zoneAt(zones, 40, 120)).toBe('a');
    expect(zoneAt(zones, 40, 160)).toBe('b');
    expect(zoneAt(zones, 200, 120)).toBeNull();
  });

  it('takes nothing else', () => {
    expect(readDrag('https://example.com')).toBeNull();
    expect(readDrag('{"kind":"file","id":"x"}')).toBeNull();
    expect(readDrag('{"kind":"book","id":""}')).toBeNull();
    expect(readDrag('null')).toBeNull();
    expect(readDrag('{"kind":"work","id":"x"}')).toBeNull();
  });
});

describe('fontScaleOf', () => {
  it('compares the page’s root text size with the usual 16 pixels', () => {
    expect(fontScaleOf('16px')).toBe(1);
    expect(fontScaleOf('20px')).toBe(1.25);
    expect(fontScaleOf('24px')).toBe(1.5);
    expect(fontScaleOf('13.6px')).toBeCloseTo(0.85);
  });

  it('is 1 when the browser gives no size', () => {
    expect(fontScaleOf('')).toBe(1);
    expect(fontScaleOf('0px')).toBe(1);
  });
});

describe('playerButtons', () => {
  it('fits the row in the width it has, down to the narrowest player pane', () => {
    // 300 points of pane minus 24 on each side.
    for (const width of [252, 264, 280, 304, 340, 400]) {
      const { button, play } = playerButtons(width);
      expect(4 * button + play).toBeLessThanOrEqual(width);
      expect(button).toBeGreaterThanOrEqual(48);
    }
  });
  it('keeps the usual sizes where there is room', () => {
    expect(playerButtons(312)).toEqual({ button: 56, play: 80 });
    expect(playerButtons(280)).toEqual({ button: 48, play: 72 });
  });
});

describe('coverOnTable', () => {
  it('leaves the controls room for five tools side by side on an unfolded phone', () => {
    // A Pixel Fold half open on a table: 701 points wide, 420 below the hinge.
    const cover = coverOnTable(701, 348);
    // A little over 5 × 76, since whole pixels can take a fraction of a point away.
    expect(701 - 48 - 32 - cover).toBeGreaterThan(381);
    expect(cover).toBeGreaterThan(230);
  });
  it('stays within the height, 320 points and a readable size', () => {
    expect(coverOnTable(1200, 280)).toBe(280);
    expect(coverOnTable(1200, 500)).toBe(320);
    expect(coverOnTable(600, 100)).toBe(120);
  });
});

describe('sideOfFold', () => {
  const book = { kind: 'book', start: 420, end: 440, width: 860, height: 900 } as const;
  it('is the room on each side of a hinge that splits the window like a book', () => {
    expect(sideOfFold(book, 'first')).toBe(420);
    expect(sideOfFold(book, 'second')).toBe(420);
    const uneven = { ...book, start: 400 };
    expect(sideOfFold(uneven, 'first')).toBe(400);
    expect(sideOfFold(uneven, 'second')).toBe(420);
    // Right to left, the screens sit right of the hinge.
    expect(sideOfFold(uneven, 'first', true)).toBe(420);
    expect(sideOfFold(uneven, 'second', true)).toBe(400);
  });
  it('is null where nothing runs down the window', () => {
    expect(sideOfFold({ kind: 'none' }, 'second')).toBeNull();
    expect(sideOfFold({ ...book, kind: 'tabletop' }, 'second')).toBeNull();
  });
});

describe('toolsInOneRow', () => {
  const tool = (key: string, shown = true, active = false) => ({ key, shown, active });
  const keys = (tools: { key: string }[]) => tools.map((x) => x.key);
  const usual = [tool('sleep'), tool('chapters'), tool('history', false), tool('bookmarks')];
  it('keeps the shown tools when they fit beside More', () => {
    expect(keys(toolsInOneRow(usual, 4))).toEqual(['sleep', 'chapters', 'bookmarks']);
    expect(keys(toolsInOneRow([tool('a'), tool('b')], 2))).toEqual(['a', 'b']);
  });
  it('leaves the last ones to More on a narrow phone', () => {
    expect(keys(toolsInOneRow([...usual, tool('cast')], 4))).toEqual([
      'sleep',
      'chapters',
      'bookmarks',
    ]);
  });
  it('keeps one in use in sight, in its usual place', () => {
    expect(keys(toolsInOneRow([...usual, tool('cast', true, true)], 4))).toEqual([
      'sleep',
      'chapters',
      'cast',
    ]);
  });
  it('leaves room for More however little fits', () => {
    expect(toolsInOneRow(usual, 1)).toEqual([]);
  });
});

describe('tabLabelScale', () => {
  it('follows the font size while a label has room', () => {
    expect(tabLabelScale(411, 1)).toBe(1);
    expect(tabLabelScale(411, 1.15)).toBe(1.15);
  });
  it('stops where “Podcasts” still fits a fifth of the window', () => {
    expect(tabLabelScale(411, 2)).toBe(1.3);
    expect(tabLabelScale(360, 2)).toBe(1.3);
    expect(tabLabelScale(320, 2)).toBeCloseTo(1.156, 2);
  });
  it('never makes a label smaller than usual', () => {
    expect(tabLabelScale(240, 2)).toBe(1);
    expect(tabLabelScale(240, 0.85)).toBe(0.85);
  });
});
