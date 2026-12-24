// Run by check-accessibility.mjs. Fails when the config Expo builds with has no icon of ours for the
// phone. Without these settings Expo gives the app Android's own green robot, and nothing in a build
// says so: Google rejected a sister app for it (2026-12-24).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig } from 'expo/config';

const root = fileURLToPath(new URL('..', import.meta.url));
const { exp } = getConfig(root, { skipSDKVersionRequirement: true });
const adaptive = exp.android?.adaptiveIcon;
const problems = [];

/** Reports a setting that is missing, or whose file isn't a 512 × 512 PNG. */
function image(setting, file) {
  if (!file) return problems.push(`${setting} is not set`);
  let png;
  try {
    png = readFileSync(join(root, file));
  } catch {
    return problems.push(`${setting}: ${file} can't be read`);
  }
  const size =
    png.subarray(1, 4).toString() === 'PNG' && `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
  if (size !== '512x512') problems.push(`${setting}: ${file} is not a 512 x 512 PNG`);
}

image('icon', exp.icon);
image('android.adaptiveIcon.foregroundImage', adaptive?.foregroundImage);
if (!/^#[0-9a-f]{6}$/i.test(adaptive?.backgroundColor ?? ''))
  problems.push('android.adaptiveIcon.backgroundColor is not a colour such as #0d0e11');

if (problems.length > 0) {
  console.error(problems.join('\n'));
  console.error("\nThe phone would show Android's own icon, or ours on the wrong background.");
  process.exit(1);
}
console.log('Icon: the phone shows ours, whole and cut to shape.');
