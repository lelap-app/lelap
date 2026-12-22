// More memory for the Gradle daemon than Expo's template gives it (2 GB heap, 512 MB metaspace).
// Since SDK 59 a release build runs out of metaspace during R8 and then hangs instead of failing:
// CI's APK jobs sat for hours after `OutOfMemoryError: Metaspace`. The Kotlin daemon inherits
// these arguments. Memory never changes the build's output, so reproducible builds stay identical.
const { withGradleProperties } = require('expo/config-plugins');

const JVM_ARGS = '-Xmx4096m -XX:MaxMetaspaceSize=1024m';

module.exports = function withGradleMemory(config) {
  return withGradleProperties(config, (mod) => {
    const rest = mod.modResults.filter(
      (item) => !(item.type === 'property' && item.key === 'org.gradle.jvmargs'),
    );
    mod.modResults = [...rest, { type: 'property', key: 'org.gradle.jvmargs', value: JVM_ARGS }];
    return mod;
  });
};
