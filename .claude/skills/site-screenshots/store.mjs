// The Play and F-Droid listing's phone pictures: which screen goes in each, the words over it, the
// ground behind it, and the page that sets them together. shoot.mjs --store takes the screens.

/** The picture, and the app's screen inside its frame: 460 × 815 dp, taken at the size it is shown. */
export const PICTURE = { width: 1080, height: 1920 };
export const SCREEN = { width: 460, height: 815, scale: 1.8 };

// Lies over the lower half of “Add a server”: add-ons have a page of their own, whose field this
// draws. The icon is the app's `addons` (Icon.tsx). In the Day theme, so it reads as laid on top.
const addonCard = (accents, day) => `<div class="card"><style>
.card { position: absolute; left: 66px; top: 1478px; width: 948px; height: 336px; box-sizing: border-box;
  padding: 56px 48px 0; border-radius: 44px; background: ${day.night}; text-align: left;
  box-shadow: 0 24px 70px rgb(0 0 0 / 0.55); }
.card div { display: flex; align-items: center; gap: 24px; }
.card b { font: 700 54px/1.2 'Space Grotesk', sans-serif; letter-spacing: -0.02em; }
.card svg { width: 64px; height: 64px; }
.card .row { margin-top: 40px; }
.card .row span { height: 112px; box-sizing: border-box; display: flex; align-items: center;
  font: 400 34px/1 Inter, sans-serif; }
.card .field { flex: 1; padding: 0 32px; border: 3px solid ${day.muted}; border-radius: 24px; }
.card .add { padding: 0 48px; border-radius: 56px; background: ${accents.amber.light}; color: ${day.night}; font-weight: 600; }
</style><div><svg viewBox="0 0 24 24" fill="none" stroke="${accents.amber.light}" stroke-width="2" stroke-linecap="round">
<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/>
<rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7M14 17.5h7"/></svg><b>Add an add-on</b></div>
<div class="row"><span class="field">https://example.org/manifest.json</span><span class="add">Add</span></div></div>`;

/**
 * In the order the listing shows them; Play shows the first three in search. `ground` is one of the
 * app's own accents (`ACCENTS` in packages/core/src/themes.ts), softened with the Day theme's
 * background so the dark screen stands out. Two short lines, then one under them.
 * `over` draws something on top of the screen.
 */
export const PICTURES = [
  {
    screen: 'player',
    ground: 'amber',
    lines: ['Fall asleep', 'to a good book'],
    under: 'The sound fades out as the timer ends.',
  },
  {
    screen: 'home',
    ground: 'teal',
    lines: ['Pick up right', 'where you left off'],
    under: 'Every book remembers its place.',
  },
  {
    screen: 'podcasts',
    ground: 'violet',
    lines: ['Your podcasts', 'live here too'],
    under: 'New episodes are marked on the cover.',
  },
  {
    screen: 'phone',
    ground: 'blue',
    lines: ['Already have books', 'on your phone?'],
    under: 'Choose the folder, and they’re in your Library.',
  },
  {
    screen: 'bookmarks',
    ground: 'rose',
    lines: ['Heard a line', 'worth keeping?'],
    under: 'Mark it, and add a note if you like.',
  },
  {
    screen: 'sleep',
    ground: 'green',
    lines: ['One more chapter,', 'then lights out'],
    under: 'Pick the minutes, or stop when the chapter ends.',
  },
  {
    screen: 'servers',
    ground: 'teal',
    lines: ['Books on your', 'own server?'],
    under: 'Connect it, or add an add-on by its address.',
    over: addonCard,
  },
  {
    screen: 'light',
    ground: 'amber',
    lines: ['Too dark for you?', 'Try it in Sepia'],
    under: 'Five themes and six accent colours.',
  },
];

/** One picture as a page: the caption, and the screen under it in a rounded frame. */
export function picturePage({ screen, ground, lines, under, over }, accents, day) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: 'Space Grotesk'; src: url(/fonts/space-grotesk.woff2); font-weight: 300 700; }
@font-face { font-family: Inter; src: url(/fonts/inter.woff2); font-weight: 100 900; }
html, body { margin: 0; width: ${PICTURE.width}px; height: ${PICTURE.height}px; overflow: hidden;
  background: color-mix(in srgb, ${accents[ground].dark} 50%, ${day.night}); color: ${day.paper}; text-align: center; }
h1 { position: absolute; inset: 72px 0 auto; margin: 0; font: 700 104px/1.06 'Space Grotesk', sans-serif;
  letter-spacing: -0.03em; }
p { position: absolute; inset: 318px 0 auto; margin: 0; font: 500 40px/1.2 Inter, sans-serif; }
img { position: absolute; left: ${(PICTURE.width - SCREEN.width * SCREEN.scale) / 2}px; top: 412px;
  width: ${SCREEN.width * SCREEN.scale}px; height: ${SCREEN.height * SCREEN.scale}px;
  border-radius: 56px; box-shadow: 0 24px 70px rgb(0 0 0 / 0.35); }
</style></head><body><h1>${lines.join('<br>')}</h1><p>${under}</p>
<img src="/store-screen/${screen}.png" alt="">${over?.(accents, day) ?? ''}</body></html>`;
}
