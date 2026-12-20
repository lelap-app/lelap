// Run by check-accessibility.mjs. Fails when a start without a screen would not find the app's
// background tasks. Android starts the app that way for the hourly refresh and the playback
// service's server tasks: the bundle's entry runs, but no screen does, and Expo Router only loads
// `app/` when one is drawn. So the file that defines the tasks must come in through the entry's
// own imports.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { main } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

/** The app's file an import names on Android, or null for a package's. */
const resolve = (from, name) => {
  if (!name.startsWith('.')) return null;
  const base = join(dirname(from), name);
  const found = ['', '.android.ts', '.android.tsx', '.native.ts', '.ts', '.tsx', '/index.ts']
    .map((end) => base + end)
    .find((path) => /\.tsx?$/.test(path) && existsSync(path));
  return found ?? null;
};

// Imports that run as the file loads: not `import type`, not `import()`.
const IMPORT = /^import\s+(?!type\b)(?:[^'"()]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;

const entry = join(root, main);
const seen = new Set();
const visit = (path) => {
  if (seen.has(path)) return;
  seen.add(path);
  for (const [, name] of readFileSync(path, 'utf8').matchAll(IMPORT)) {
    const next = resolve(path, name);
    if (next) visit(next);
  }
};
if (existsSync(entry)) visit(entry);

const tasks = join(root, 'src/background.ts');
const problems = [];
if (!seen.has(tasks)) {
  problems.push(
    `${main} (package.json's main) does not load src/background.ts, so Android's background runs find no task`,
  );
}
if (!/^TaskManager\.defineTask/m.test(readFileSync(tasks, 'utf8'))) {
  problems.push('src/background.ts defines no task as it loads');
}
// A screenless start reads no more than it needs: the rest comes in when a task runs.
for (const heavy of ['src/db.ts', 'src/player.tsx']) {
  if (seen.has(join(root, heavy)))
    problems.push(`${relative(root, entry)} loads ${heavy} before anything asked for it`);
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
