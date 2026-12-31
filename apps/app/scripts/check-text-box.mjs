// Fails when the text box of our own (modules/boxes) is left out of the build, or when React Native
// starts its box in another way than ours does: then bring QuietBoxManager in line with it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { withFirst } = require('../plugins/withQuietBoxes.js');

const APPLICATION = `import android.app.Application

        PackageList(this).packages.apply {
        }
`;
const first = withFirst(APPLICATION);
assert.match(first, /import app\.lelap\.boxes\.QuietBoxes\n/);
assert.match(first, /packages\.apply \{\n {10}add\(0, QuietBoxes\(\)\)\n/);
assert.equal(withFirst(first), first, 'it goes in once');
assert.throws(() => withFirst('class MainApplication'), /MainApplication looks different/);

assert.ok(require('../app.json').expo.plugins.includes('./plugins/withQuietBoxes'));

const manager = readFileSync(
  join(
    dirname(require.resolve('react-native/package.json')),
    'ReactAndroid/src/main/java/com/facebook/react/views/textinput/ReactTextInputManager.kt',
  ),
  'utf8',
);
const made = /fun createViewInstance\([^]*?return editText/.exec(manager)?.[0] ?? '';
assert.equal(
  made.replace(/\/\/.*/g, '').replace(/\s+/g, ' '),
  'fun createViewInstance(context: ThemedReactContext): ReactEditText { ' +
    'val editText = ReactEditText(context) ' +
    'val inputType = editText.inputType ' +
    'editText.inputType = inputType and (InputType.TYPE_TEXT_FLAG_MULTI_LINE.inv()) ' +
    'editText.returnKeyType = "done" ' +
    'editText.layoutParams = ViewGroup.LayoutParams( ViewGroup.LayoutParams.WRAP_CONTENT, ' +
    'ViewGroup.LayoutParams.WRAP_CONTENT, ) return editText',
  'React Native starts its text box in another way: see modules/boxes',
);
