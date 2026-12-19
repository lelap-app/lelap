// Settings the F-Droid listing needs, in every build so the direct APK and the F-Droid APK come
// from the same Gradle setup:
// - no dependency metadata block: it is encrypted with a Google key, which F-Droid's scanner
//   rejects and nobody else can read;
// - native code built for the app (React Native's codegen and app modules) and by every library
//   module with C++ (Reanimated, Screens, Expo modules) records source paths relative to the
//   repository and Gradle's cache, not this machine's folders, so a build in another folder gives
//   the same bytes. Without it the libraries' build IDs differ between folders (M54);
// - the embedded update manifest, which expo-updates stamps with a random ID and the build time,
//   gets the time of the release commit (or SOURCE_DATE_EPOCH), and an ID from that time, the
//   distribution and its contents, so two builds of one commit are the same bytes and no two
//   releases share an ID: the contents name only the images, not the JavaScript (M70). Since M54 in the direct build too: the `ota` job
//   dates a tag's bundle with the same commit time, so the APK still skips the bundle it carries;
// - release builds name `localhost` as the dev server: React Native's Gradle plugin writes the
//   build machine's IP address into a resource of every build type otherwise;
// - with EXPO_PUBLIC_LELAP_DISTRIBUTION=fdroid or play, no REQUEST_INSTALL_PACKAGES: those builds
//   never install updates themselves (see src/config.ts); in every build, no SYSTEM_ALERT_WINDOW.
const {
  withAndroidManifest,
  withAppBuildGradle,
  withProjectBuildGradle,
} = require('expo/config-plugins');

const MARKER = '// lelap: reproducible build';

// Compiler flags that turn the repository, Gradle's cache and the NDK into fixed prefixes. On
// macOS /tmp and /var are links into /private, and compilers see either spelling, so both are
// mapped. The build folder CMake compiles in is named after a hash of absolute paths
// (.cxx/RelWithDebInfo/<hash>), so the debug info names "." as that folder instead.
const maps = (
  indent,
) => `def ndk = { try { android.ndkDirectory.canonicalPath } catch (ignored) { null } }()
${indent}def maps = [
${indent}    (rootProject.projectDir.parentFile.parentFile.parentFile.canonicalPath): '/lelap',
${indent}    (gradle.gradleUserHomeDir.canonicalPath): '/gradle',
${indent}    (ndk): '/ndk',
${indent}].findAll { path, to -> path }.collectMany { path, to ->
${indent}    (path.startsWith('/private/') ? [path, path.substring(8)] : [path]).collect { "-ffile-prefix-map=\${it}=\${to}" }
${indent}} + ['-ffile-compilation-dir=.']`;

// After each library module's own build.gradle, before Android's plugin reads it.
const LIBRARY_PATHS = `
// lelap: reproducible native libraries (plugins/withReproducibleBuild.js)
def lelapMapPaths = { sub ->
    def android = sub.extensions.findByName('android')
    if (sub.plugins.hasPlugin('com.android.library') && android != null) {
        ${maps('        ')}
        android.defaultConfig.externalNativeBuild.cmake.cFlags(*maps)
        android.defaultConfig.externalNativeBuild.cmake.cppFlags(*maps)
        // Reanimated adds -flto=thin to release builds, and ThinLTO names symbols after a hash
        // that depends on the build folder, so F-Droid's rebuild could not match. Its CMakeLists
        // appends that flag to CMAKE_CXX_FLAGS; the per-config flags come after it on the
        // command line, so this keeps CMake's defaults (-O2 -g -DNDEBUG) and turns LTO off.
        if (sub.path == ':react-native-reanimated') {
            // Android's Gradle plugin builds release native code as RelWithDebInfo.
            android.defaultConfig.externalNativeBuild.cmake.arguments(
                '-DCMAKE_CXX_FLAGS_RELWITHDEBINFO=-O2 -g -DNDEBUG -fno-lto')
        }
    }
}
// React Native's root plugin has some projects evaluated before this runs.
subprojects { sub ->
    if (sub.state.executed) lelapMapPaths(sub) else sub.afterEvaluate { lelapMapPaths(sub) }
}
`;

const FIXED_MANIFEST = `
// lelap: fixed embedded update manifest (plugins/withReproducibleBuild.js)
tasks.configureEach { task ->
    if (task.name ==~ /create.*ReleaseUpdatesResources/) {
        task.doLast {
            def file = new File(task.assetDir.get().asFile, 'app.manifest')
            if (!file.exists()) return
            def manifest = new groovy.json.JsonSlurper().parse(file)
            manifest.remove('id')
            manifest.remove('commitTime')
            def epoch = System.getenv('SOURCE_DATE_EPOCH') ?:
                ['git', 'log', '-1', '--format=%ct'].execute(null, rootDir).text.trim()
            manifest.commitTime = (epoch as long) * 1000
            def distribution = System.getenv('EXPO_PUBLIC_LELAP_DISTRIBUTION') ?: 'direct'
            def body = distribution + groovy.json.JsonOutput.toJson(manifest)
            manifest.id = UUID.nameUUIDFromBytes(body.getBytes('UTF-8')).toString()
            file.text = groovy.json.JsonOutput.toJson(manifest)
        }
    }
}
`;

// A build type's value wins over the default config's, where React Native's plugin puts the IP.
const NO_HOST_IP = `
// lelap: no build machine address in release builds (plugins/withReproducibleBuild.js)
android.buildTypes.release.resValue('string', 'react_native_dev_server_ip', 'localhost')
`;

module.exports = function withReproducibleBuild(config) {
  config = withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes(MARKER)) {
      mod.modResults.contents = mod.modResults.contents.replace(
        /defaultConfig\s*\{/,
        (open) => `${open}
        externalNativeBuild {
            cmake {
                ${maps('                ')}
                cFlags(*maps)
                cppFlags(*maps)
            }
        }`,
      );
      mod.modResults.contents = mod.modResults.contents.replace(
        /android\s*\{/,
        (open) => `${open}
    ${MARKER}
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }`,
      );
    }
    return mod;
  });
  config = withProjectBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('reproducible native libraries')) {
      mod.modResults.contents += LIBRARY_PATHS;
    }
    return mod;
  });
  config = withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('fixed embedded update manifest')) {
      mod.modResults.contents += FIXED_MANIFEST;
    }
    if (!mod.modResults.contents.includes('no build machine address')) {
      mod.modResults.contents += NO_HOST_IP;
    }
    return mod;
  });
  const distribution = process.env.EXPO_PUBLIC_LELAP_DISTRIBUTION ?? '';
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const permissions = (manifest['uses-permission'] ??= []);
    const remove = (name) => {
      const found = permissions.find((p) => p.$['android:name'] === name);
      if (found) found.$['tools:node'] = 'remove';
      else permissions.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
    };
    // Expo asks for drawing over other apps by default; nothing in Lelap does, and stores ask why.
    remove('android.permission.SYSTEM_ALERT_WINDOW');
    // Neither the F-Droid nor the Play build installs APKs: the store does (Play allows the
    // permission only to apps whose purpose is installing apps).
    if (['fdroid', 'play'].includes(distribution)) {
      remove('android.permission.REQUEST_INSTALL_PACKAGES');
    }
    // Restricted on Play; the download module opens the battery settings list without it.
    if (distribution === 'play') {
      remove('android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');
    }
    return mod;
  });
  return config;
};
