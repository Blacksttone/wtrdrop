#!/usr/bin/env bash
# Build the Google Play bundle (.aab) — upload it in Play Console → Release.
#
#   WD_KEYSTORE_FILE=upload.jks WD_KEYSTORE_PASSWORD=... WD_KEY_ALIAS=upload WD_KEY_PASSWORD=... \
#   ANDROID_HOME=/opt/android-sdk scripts/android-play-bundle.sh
#
# Use your Play *upload key* (keep it and its passwords safe; never commit them).
# The Play build has no self-update and no in-app supplier subscription payment (VITE_DISTRIBUTION=play).
# Version name/code are read from android/app/build.gradle; Play needs a higher versionCode for every upload.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${WD_KEYSTORE_FILE:?set WD_KEYSTORE_FILE to your upload keystore}"
CODE=$(grep -oP 'versionCode \K[0-9]+' "$ROOT/android/app/build.gradle")
NAME=$(grep -oP 'versionName "\K[^"]+' "$ROOT/android/app/build.gradle")
echo "Building Play bundle $NAME (code $CODE)"
cd "$ROOT"
VITE_DISTRIBUTION=play npm run build >/dev/null
npx cap sync android >/dev/null
(cd android && ./gradlew bundleRelease --no-daemon -q)
mkdir -p "$ROOT/dist-play"
OUT="$ROOT/dist-play/waterdrop-$NAME-$CODE.aab"
cp "$ROOT/android/app/build/outputs/bundle/release/app-release.aab" "$OUT"
echo "Bundle ready: $OUT ($(( $(stat -c %s "$OUT") / 1024 / 1024 )) MB)"
