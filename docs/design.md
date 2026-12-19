# Design

The look of the Lelap app: its colour roles, themes, accents and type scale. The values live in
code, which is the source of truth; this page says where and how they fit. Wording and tone are in
the `voice` skill (`.claude/skills/voice/SKILL.md`); what the app must do is in
[`spec.md`](spec.md).

## Colours by role

Every colour in the app is one of ten roles, defined in `packages/core/src/themes.ts` (`TOKENS`,
M108) and set as CSS variables (`--color-<role>`) by `apps/app/src/theme.tsx`. Tailwind exposes
them as classes (`apps/app/tailwind.config.js`): `bg-night`, `text-paper` and so on. The names are
the night theme's, kept so every class stays as it is: `night` is the background and `paper` the
main text, also on a light theme. A theme file names them for people (`FILE_NAMES`):

| Role     | In a theme file | Used for                                  |
| -------- | --------------- | ----------------------------------------- |
| `night`  | `background`    | The background                            |
| `raised` | `surface`       | Cards                                     |
| `paper`  | `text`          | Main text                                 |
| `soft`   | `secondary`     | Secondary text                            |
| `muted`  | `muted`         | Muted text, icons and outlines            |
| `line`   | `line`          | Lines, borders, a chosen or pressed row   |
| `amber`  | `accent`        | The accent the listener picks             |
| `ink`    | `onAccent`      | Text on the accent: buttons, chosen chips |
| `danger` | `danger`        | Danger                                    |
| `ok`     | `success`       | Success                                   |

`apps/app/global.css` holds the night theme with amber as the defaults until the listener's theme
loads. Keyboard focus on the web is an outline in the accent, wider in high contrast
(`--focus-width`).

## Themes

Five built-in themes (`THEMES`), or the phone's light or dark setting (`system`), or a theme read
from a file (`custom`, at most 4 KB, colours only):

| Theme      | Dark | High contrast | Background |
| ---------- | ---- | ------------- | ---------- |
| `night`    | yes  | no            | `#0d0e11`  |
| `dusk`     | yes  | no            | `#1b2030`  |
| `day`      | no   | no            | `#f4f1ea`  |
| `sepia`    | no   | no            | `#efe3c8`  |
| `contrast` | yes  | yes           | `#000000`  |

High contrast means text at 7:1 (WCAG AAA), borders at 3:1, larger focus rings and no text over
pictures. Car mode and the stats derive their own palettes from the theme (`carTheme`,
`carPalette`, `statsPalette`).

## Accents

Six accents from the profile tiles' colours (`ACCENTS`, M9): amber, teal, rose, blue, green and
violet. Each has a bright shade for dark themes, a deep one for light themes and one for high
contrast, so either reads as text and carries text on it.

## Contrast rules

`themePairs` lists every pair of colours the app draws one on the other, with the ratio it needs:
text on the background and on cards at 4.5:1 (7:1 in high contrast), text on the accent at
4.5:1, icons and outlines of controls at 3:1 (WCAG 1.4.11). `apps/app/scripts/check-accessibility.mjs`
checks every theme with every accent, car mode's and the stats' included, as part of
`pnpm test`.

## Type scale

Every text size is one of six (M149), in `apps/app/tailwind.config.js`;
`apps/app/scripts/check-type-scale.mjs` fails on any other:

| Class     | Size | Line height |
| --------- | ---: | ----------: |
| `title`   | 30px |        36px |
| `heading` | 22px |        28px |
| `section` | 18px |        28px |
| `body`    | 16px |        24px |
| `detail`  | 14px |        20px |
| `caption` | 12px |        16px |

Spacing and sizes use Tailwind's scale at 16 to the rem on the phone and the web alike
(`inlineRem` in `apps/app/metro.config.js`), so `h-12` is 48 dp, the smallest touch target.

On the web the sizes are in rem (`apps/app/metro/webTextSize.js`, M83), so text follows the
browser's default size, from 0.85 to 2 times the table; line heights follow too, spacing and icons
don't. Layouts that make room for large text read `useFontScale()`
(`apps/app/src/platform/fontScale.ts`), never `useWindowDimensions().fontScale`, which is always 1
on the web.

## Mascot

Lori, a slow loris asleep with headphones on, drawn as a wild animal at night, never as a pet;
Fen (fennec fox) and Ollie (sea otter) are profile pictures (see the brief's Mascot decision). The
component is `apps/app/src/components/Lori.tsx`.
