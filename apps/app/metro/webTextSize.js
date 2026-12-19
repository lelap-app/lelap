// Text on the web follows the browser's default text size (M83), as Android's follows the phone's.
// tailwind.config.js uses this for the web only; scripts/check-web-text.mjs checks both platforms.
const defaults = require('tailwindcss/defaultTheme');
const plugin = require('tailwindcss/plugin');

const ROOT_PX = 16;
// Android's own range: its smallest and largest font scale, the one the layouts are checked at.
const MIN_SCALE = 0.85;
const MAX_SCALE = 2;

/** Every rem in a theme section as the pixels it is at the usual 16. */
const inPixels = (section) =>
  Object.fromEntries(
    Object.entries(section).map(([name, value]) => [
      name,
      value.replace(/([\d.]+)rem/g, (_, rem) => `${Number(rem) * ROOT_PX}px`),
    ]),
  );

/** A text size in rem. Text with `max-text-[1.5]` stops growing there, as maxFontSizeMultiplier does. */
const scaled = (px) => {
  const size = Number.parseFloat(px);
  return `min(${size / ROOT_PX}rem, calc(${size}px * var(--text-cap, ${MAX_SCALE})))`;
};

module.exports = {
  /** The type scale in rem; at the usual 16 pixels it is the same to the pixel. */
  webFontSize: (scale) =>
    Object.fromEntries(
      Object.entries(scale).map(([name, [size, { lineHeight }]]) => [
        name,
        [scaled(size), { lineHeight: scaled(lineHeight) }],
      ]),
    ),
  // Only text grows, so a narrow window keeps its room: Tailwind's spacing is in rem too.
  webTheme: {
    spacing: inPixels(defaults.spacing),
    borderRadius: inPixels(defaults.borderRadius),
    // Tailwind's own maxWidth is a function of the theme; these are its named widths.
    maxWidth: { xs: '320px', sm: '384px', md: '448px', lg: '512px', xl: '576px', '2xl': '672px' },
  },
  webTextSize: plugin(({ addBase, matchUtilities }) => {
    addBase({
      html: {
        fontSize: `clamp(${MIN_SCALE * ROOT_PX}px, 100%, ${MAX_SCALE * ROOT_PX}px)`,
      },
      // react-native-web gives text without a size class 14 pixels; its Text and TextInput are the
      // elements with dir="auto".
      "[dir='auto']": { fontSize: `${14 / ROOT_PX}rem` },
    });
    matchUtilities({ 'max-text': (cap) => ({ '--text-cap': cap }) });
  }),
};
