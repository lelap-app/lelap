// Fails when the web app's text stops following the browser's default text size, or anything else
// starts to (M83). Builds the stylesheet as Metro does, once for the web and once for Android:
// on the web only text is in rem, at exactly the scale's pixels when the default is 16; Android's
// stylesheet has none of it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(join(root, 'package.json'));
const postcss = createRequire(require.resolve('tailwindcss'))('postcss');

// NativeWind reads the platform from the environment as it loads, so each needs its own process.
if (process.argv[2] === '--css') {
  process.chdir(root);
  const input = join(root, 'global.css');
  const { css } = await postcss([require('tailwindcss')(join(root, 'tailwind.config.js'))]).process(
    readFileSync(input, 'utf8'),
    { from: input },
  );
  process.stdout.write(css);
  process.exit(0);
}

const build = (platform) =>
  postcss.parse(
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--css'], {
      env: { ...process.env, NATIVEWIND_OS: platform },
      encoding: 'utf8',
      maxBuffer: 1 << 26,
    }),
  );

const web = build('web');
const android = build('android');
const problems = [];

/** The last value a plain selector gives a property. */
const valueOf = (css, selector, prop) => {
  let value = null;
  css.walkRules((rule) => {
    if (rule.selectors.includes(selector)) rule.walkDecls(prop, (d) => (value = d.value));
  });
  return value;
};
/** A length in pixels at a root size, for the forms the stylesheet uses. */
const pixels = (value, rootPx, cap = 2) => {
  const capped = /^min\(([\d.]+)rem, calc\(([\d.]+)px \* var\(--text-cap, 2\)\)\)$/.exec(
    value ?? '',
  );
  return capped ? Math.min(Number(capped[1]) * rootPx, Number(capped[2]) * cap) : NaN;
};

const TEXT = new Set(['font-size', 'line-height']);
web.walkDecls((d) => {
  if (/\drem\b/.test(d.value) && !TEXT.has(d.prop))
    problems.push(`web: ${d.parent.selector} { ${d.prop}: ${d.value} } grows with the text`);
});

const { fontSize } = require('./tailwind.config.js').theme.extend;
for (const name of Object.keys(fontSize)) {
  for (const prop of TEXT) {
    const points = Number.parseFloat(valueOf(android, `.text-${name}`, prop));
    const value = valueOf(web, `.text-${name}`, prop);
    for (const [rootPx, cap, want] of [
      [16, 2, points],
      [24, 2, points * 1.5],
      [24, 1.2, points * 1.2],
    ])
      if (!(Math.abs(pixels(value, rootPx, cap) - want) < 1e-9))
        problems.push(
          `web: text-${name} ${prop}: ${value} is not ${want}px at a ${rootPx}px default and a cap of ${cap}`,
        );
  }
}
if (valueOf(web, 'html', 'font-size') !== 'clamp(13.6px, 100%, 32px)')
  problems.push('web: html does not take the browser’s default text size, within 0.85 to 2');
if (valueOf(web, "[dir='auto']", 'font-size') !== '0.875rem')
  problems.push('web: text without a size class does not follow the browser’s default text size');
if (/font-size: [^;]*rem|--text-cap|\[dir|clamp\(/.test(android.toString()))
  problems.push('android: the web’s text rules reached Android’s stylesheet');

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Web text: it follows the browser’s default size, and nothing else does.');
// Run from here, not from `package.json`: see check-accessibility.mjs.
await import('./check-web-sandbox.mjs');
