#!/usr/bin/env bash
# Builds one unsigned release APK for one CPU type, with the same commands as F-Droid's recipe
# (docs/fdroid/app.lelap.yml), checks its versionCode and CPU type, and copies it to OUT_DIR
# under its release name. Run from the repository root after `pnpm install`; needs JDK 21 and
# the Android SDK. In GitHub Actions it also sets the step outputs `name`, `sha256` and, for the
# direct build, `runtime`. `play` builds the unsigned Google Play bundle (AAB) for both CPU types
# instead (M161); its ABI argument is `bundle`.
#   scripts/unsigned-apk.sh direct|fdroid arm64-v8a|armeabi-v7a TAG OUT_DIR
#   scripts/unsigned-apk.sh play bundle TAG OUT_DIR
set -euo pipefail

distribution="${1:?usage: unsigned-apk.sh direct|fdroid|play ABI|bundle TAG OUT_DIR}"
abi="${2:?usage: unsigned-apk.sh direct|fdroid|play ABI|bundle TAG OUT_DIR}"
tag="${3:?usage: unsigned-apk.sh direct|fdroid|play ABI|bundle TAG OUT_DIR}"
out="${4:?usage: unsigned-apk.sh direct|fdroid|play ABI|bundle TAG OUT_DIR}"
outputs="${GITHUB_OUTPUT:-/dev/null}"

# release.mts writes step outputs itself when GITHUB_OUTPUT is set; here it only prints.
release() { GITHUB_OUTPUT='' node scripts/release.mts "$@"; }

case "$distribution" in
  direct) unset EXPO_PUBLIC_LELAP_DISTRIBUTION; flavour='' ;;
  # F-Droid's recipe sets no other EXPO_PUBLIC_ variable, and the bundler inlines each one it
  # finds, so the code would differ from F-Droid's rebuild even with the default values.
  fdroid)
    unset "${!EXPO_PUBLIC_@}"
    export EXPO_PUBLIC_LELAP_DISTRIBUTION=fdroid
    flavour=fdroid
    ;;
  play) export EXPO_PUBLIC_LELAP_DISTRIBUTION=play; flavour=play ;;
  *) echo "Unknown distribution: $distribution" >&2; exit 1 ;;
esac

if [ "$distribution" = play ]; then
  apk_info="$(release bundle "$tag")"
else
  apk_info="$(release apk "$tag" "$abi" ${flavour:+"$flavour"})"
fi
name="$(sed -n 's/^name=//p' <<< "$apk_info")"
code="$(sed -n 's/^code=//p' <<< "$apk_info")"

release stamp "$tag" > /dev/null
pnpm --filter @lelap/app exec expo prebuild --platform android --no-install --clean

if [ "$distribution" = play ]; then
  unset LELAP_KEYSTORE_PATH
  (cd apps/app/android && LELAP_UNSIGNED=1 ./gradlew --no-daemon :app:bundleRelease \
    -PlelapVersionDigit=3)
  built="apps/app/android/app/build/outputs/bundle/release/app-release.aab"
  # The merged manifest is plain XML, unlike the bundle's; check the code and that the build
  # can't install APKs (Play refuses that permission).
  merged="$(find apps/app/android/app/build/intermediates -path '*release*' -name AndroidManifest.xml \
    -path '*merged_manifest*' | head -n 1)"
  grep -q "android:versionCode=\"$code\"" "$merged" || {
    echo "::error::$name: versionCode is not $code" >&2
    exit 1
  }
  if grep -Eq 'REQUEST_INSTALL_PACKAGES|REQUEST_IGNORE_BATTERY_OPTIMIZATIONS' "$merged"; then
    echo "::error::$name asks for a permission Play restricts" >&2
    exit 1
  fi
  mkdir -p "$out"
  cp "$built" "$out/$name"
  sha256="$( (cd "$out" && sha256sum -- "$name") | cut -d' ' -f1)"
  {
    echo "name=$name"
    echo "sha256=$sha256"
  } >> "$outputs"
  echo "$sha256  $name"
  exit 0
fi

# The native fingerprint this APK is built with; the `ota` job publishes bundles for it.
if [ "$distribution" = direct ]; then
  runtime="$(pnpm --silent --filter @lelap/app exec expo-updates runtimeversion:resolve --platform android | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).runtimeVersion))')"
  echo "runtime=$runtime" >> "$outputs"
  echo "Runtime version: $runtime"
fi

# Unsigned whatever the environment holds: withReleaseSigning signs when it sees a keystore.
unset LELAP_KEYSTORE_PATH
(cd apps/app/android && LELAP_UNSIGNED=1 ./gradlew --no-daemon :app:assembleRelease \
  "-PreactNativeArchitectures=$abi")
built="apps/app/android/app/build/outputs/apk/release/app-release-unsigned.apk"

# A wrong versionCode or a second CPU type would reach phones that can't install it.
tools="${ANDROID_HOME:?ANDROID_HOME is not set}/build-tools/$(ls -1 "$ANDROID_HOME/build-tools" | sort -V | tail -n 1)"
badging="$("$tools/aapt2" dump badging "$built")"
grep -q "versionCode='$code'" <<< "$badging" || {
  echo "::error::$name: versionCode is not $code" >&2
  exit 1
}
native="$(sed -n 's/^native-code: //p' <<< "$badging")"
[ "$native" = "'$abi'" ] || {
  echo "::error::$name: native code for $native, not '$abi'" >&2
  exit 1
}

# The signing job only checks alignment (rewriting would break F-Droid's comparison); fail here
# already, so CI on main notices a packaging change before a tag does.
"$tools/zipalign" -c -P 16 4 "$built"

mkdir -p "$out"
cp "$built" "$out/$name"
sha256="$( (cd "$out" && sha256sum -- "$name") | cut -d' ' -f1)"
{
  echo "name=$name"
  echo "sha256=$sha256"
} >> "$outputs"
echo "$sha256  $name"
