#!/usr/bin/env bash
# Build the Google Play bundle (.aab) — upload it in Play Console → Release.
#
#   ANDROID_HOME=/opt/android-sdk scripts/android-play-bundle.sh
#
# Signs with the Play *upload key*: restored from the Supabase Vault (scripts/android-key.sh) when it is
# not already in ~/.android. Override with WD_KEYSTORE_FILE / WD_KEYSTORE_PASSWORD / WD_KEY_ALIAS / WD_KEY_PASSWORD.
# The Play build has no self-update and no in-app supplier subscription payment (VITE_DISTRIBUTION=play).
# Version name/code are read from android/app/build.gradle; Play needs a higher versionCode for every upload.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -z "${WD_KEYSTORE_FILE:-}" ]; then
  [ -f "$HOME/.android/waterdrop-upload.jks" ] || "$ROOT/scripts/android-key.sh" restore
  export WD_KEYSTORE_FILE="$HOME/.android/waterdrop-upload.jks" WD_KEY_ALIAS=upload
  WD_KEYSTORE_PASSWORD="$(cat "$HOME/.android/waterdrop-upload.pass")"; export WD_KEYSTORE_PASSWORD WD_KEY_PASSWORD="$WD_KEYSTORE_PASSWORD"
fi
CODE=$(grep -oP 'versionCode \K[0-9]+' "$ROOT/android/app/build.gradle")
NAME=$(grep -oP 'versionName "\K[^"]+' "$ROOT/android/app/build.gradle")
echo "Building Play bundle $NAME (code $CODE)"
cd "$ROOT"
WD_NO_PRERENDER=1 VITE_DISTRIBUTION=play npm run build >/dev/null
npx cap sync android >/dev/null
(cd android && ./gradlew bundleRelease --no-daemon -q)
mkdir -p "$ROOT/dist-play"
OUT="$ROOT/dist-play/waterdrop-$NAME-$CODE.aab"
cp "$ROOT/android/app/build/outputs/bundle/release/app-release.aab" "$OUT"
# Must be signed with the upload key, never the debug key (Play rejects debug-signed bundles).
jarsigner -verify -certs -verbose "$OUT" 2>/dev/null | grep -q "X.509, CN=Waterdrop" || { echo "Bundle is not signed with the Waterdrop upload key. Aborting."; exit 1; }
echo "Bundle ready: $OUT ($(( $(stat -c %s "$OUT") / 1024 / 1024 )) MB)"
