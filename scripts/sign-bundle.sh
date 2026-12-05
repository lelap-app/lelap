#!/usr/bin/env bash
# Signs the unsigned Google Play bundle (AAB) the build job made, after checking it is the file it
# hashed (M161). Play takes it as the upload, and with Play App Signing on our own key it signs the
# APKs it makes from it with that key too, so Play, F-Droid and our APKs share one certificate.
# EXPECTED holds `sha256  name` for the bundle; IN_DIR holds exactly that file. Needs the keystore
# in LELAP_KEYSTORE_PATH, LELAP_KEYSTORE_PASSWORD, LELAP_KEY_ALIAS and LELAP_KEY_PASSWORD, and a JDK
# (jarsigner: bundles carry a JAR signature, not an APK signing block).
#   scripts/sign-bundle.sh EXPECTED IN_DIR OUT_DIR
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
expected="$(cd "$(dirname "${1:?usage: sign-bundle.sh EXPECTED IN_DIR OUT_DIR}")" && pwd)/$(basename "$1")"
in="${2:?usage: sign-bundle.sh EXPECTED IN_DIR OUT_DIR}"
out="${3:?usage: sign-bundle.sh EXPECTED IN_DIR OUT_DIR}"
: "${LELAP_KEYSTORE_PATH:?}" "${LELAP_KEYSTORE_PASSWORD:?}" "${LELAP_KEY_ALIAS:?}" "${LELAP_KEY_PASSWORD:?}"
allowed="$(sed -nE 's/^AllowedAPKSigningKeys: *([0-9a-f]{64}) *$/\1/p' "$root/docs/fdroid/app.lelap.yml")"
[ -n "$allowed" ] || {
  echo "::error::No AllowedAPKSigningKeys in docs/fdroid/app.lelap.yml" >&2
  exit 1
}

# One line, a hash and a plain file name, so nothing else reaches the commands below.
if ! grep -Exq '[0-9a-f]{64}  lelap-[0-9A-Za-z.-]+-play\.aab' "$expected" || [ "$(wc -l < "$expected")" -ne 1 ]; then
  echo "::error::Unexpected content in $expected" >&2
  exit 1
fi
name="$(cut -c 67- "$expected")"
if [ "$(ls -1 "$in")" != "$name" ]; then
  echo "::error::$in does not hold exactly the bundle the build job reported" >&2
  exit 1
fi
(cd "$in" && sha256sum --strict --check "$expected")

mkdir -p "$out"
jarsigner -keystore "$LELAP_KEYSTORE_PATH" -storepass:env LELAP_KEYSTORE_PASSWORD \
  -keypass:env LELAP_KEY_PASSWORD \
  -signedjar "$out/$name" "$in/$name" "$LELAP_KEY_ALIAS" > /dev/null
# The same certificate as the APKs, or Play would hold a key no other channel shares.
cert="$(keytool -printcert -jarfile "$out/$name" | sed -nE 's/^[[:space:]]*SHA256: *([0-9A-F:]+)$/\1/p' |
  tr -d ':' | tr 'A-F' 'a-f' | sort -u)"
if [ "$cert" != "$allowed" ]; then
  rm -f "$out/$name"
  echo "::error::$name is signed with '${cert//$'\n'/, }', not the certificate in AllowedAPKSigningKeys ($allowed)" >&2
  exit 1
fi
echo "Signed $name with certificate SHA-256 $cert"
