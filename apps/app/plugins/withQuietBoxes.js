// Lelap's own text boxes (modules/boxes) in place of React Native's. React Native takes a view from the first
// package that has it, and autolinking puts its own first, so this one goes before them all.
const { withMainApplication } = require('expo/config-plugins');

const IMPORT = 'import app.lelap.boxes.QuietBoxes\n';
const FIRST = '          add(0, QuietBoxes())\n';

/** The application's Kotlin with the package put first, once. */
function withFirst(kotlin) {
  if (kotlin.includes(FIRST)) return kotlin;
  const imports = 'import android.app.Application\n';
  const packages = 'PackageList(this).packages.apply {\n';
  if (!kotlin.includes(imports) || !kotlin.includes(packages))
    throw new Error('MainApplication looks different: see plugins/withQuietBoxes.js');
  return kotlin.replace(imports, `${imports}${IMPORT}`).replace(packages, `${packages}${FIRST}`);
}

module.exports = function withQuietBoxes(config) {
  return withMainApplication(config, (mod) => {
    mod.modResults.contents = withFirst(mod.modResults.contents);
    return mod;
  });
};
module.exports.withFirst = withFirst;
