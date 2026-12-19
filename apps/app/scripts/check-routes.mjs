// Run by check-accessibility.mjs. Fails when a screen in `app/` is missing from `src/routes.ts`, or the list names one that is
// gone: a screen left out could open twice on a quick double tap. Also runs a page brought forward
// through Expo Router's own stack router.
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { reopenOnTop, SCREENS, singularId } from '../src/routes.ts';

const appDir = fileURLToPath(new URL('../app', import.meta.url));

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name.startsWith('(') ? [] : files(path);
    return /\.tsx$/.test(name) && !name.startsWith('_') && !name.startsWith('+') ? [path] : [];
  });

const onDisk = new Set(files(appDir).map((f) => relative(appDir, f).replace(/\.tsx$/, '')));
const listed = new Set(SCREENS);
const problems = [
  ...[...onDisk].filter((s) => !listed.has(s)).map((s) => `app/${s}.tsx is not in src/routes.ts`),
  ...[...listed]
    .filter((s) => !onDisk.has(s))
    .map((s) => `src/routes.ts lists ${s}, which is gone`),
];
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}

// A book, its series, the same book again: on Android the book must come back under a new key.
const require = createRequire(import.meta.url);
const expoRouter = dirname(require.resolve('expo-router/package.json'));
const { StackRouter } = require(join(expoRouter, 'build/react-navigation/routers/StackRouter.js'));
const routeNames = ['item', 'series'];
const options = {
  routeNames,
  routeGetIdList: Object.fromEntries(
    routeNames.map((name) => [name, ({ params }) => singularId(name, params ?? {})]),
  ),
};
const original = StackRouter({});
const router = { ...original, ...reopenOnTop(original) };
const route = (name, id, n) => ({ key: `${name}:${n}`, name, params: { id } });
const stack = {
  stale: false,
  type: 'stack',
  key: 'navigator:root',
  routeNames,
  routeKeySeq: 3,
  index: 2,
  routes: [route('item', 'a', 0), route('item', 'b', 1), route('series', 's', 2)],
};
const open = (state, type, name, id, more) =>
  router.getStateForAction(state, { type, payload: { name, params: { id }, ...more } }, options)
    .state;
const ids = (state) => state.routes.slice(0, state.index + 1).map((r) => r.params.id);
for (const type of ['PUSH', 'NAVIGATE']) {
  const back = open(stack, type, 'item', 'a');
  assert.deepEqual(ids(back), ['b', 's', 'a'], `${type}: the page is open once, on top`);
  const keys = back.routes.map((r) => r.key);
  assert.ok(!keys.includes('item:0'), `${type}: a page brought forward gets a new key`);
  assert.equal(new Set(keys).size, 3, `${type}: keys stay unique`);
  // A second tap on the page in front changes nothing; a new page opens on top.
  assert.deepEqual(
    open(stack, type, 'series', 's').routes.map((r) => r.key),
    ['item:0', 'item:1', 'series:2'],
  );
  assert.deepEqual(ids(open(stack, type, 'item', 'c')), ['a', 'b', 's', 'c']);
}
// Going back down to a page keeps it as it was.
const down = open(stack, 'NAVIGATE', 'item', 'a', { pop: true });
assert.deepEqual(
  down.routes.map((r) => r.key),
  ['item:0'],
);

console.log(`routes: ${onDisk.size} screens, all singular`);
