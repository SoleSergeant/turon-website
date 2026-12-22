#!/usr/bin/env bash
# Builds the signed installer: dist-apk/TuronAdmin-<version>-<number>.apk
#   KEYSTORE=/path/turon-admin.jks KEYSTORE_PASSWORD=… npm run apk
# Every version must be signed with the same key, or phones refuse the update. The key is never in git.
# Needs Java 21 and the Android SDK (ANDROID_HOME). ABIS=x86_64 builds one for an emulator.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${KEYSTORE:?Path to the signing key}" "${KEYSTORE_PASSWORD:?Password of the signing key}"
export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}" NODE_ENV=production
ABIS="${ABIS:-arm64-v8a,armeabi-v7a}"

npx tsc --noEmit
CI=1 npx expo prebuild -p android --no-install --clean
NAME=$(npx expo config --json | node -p 'const c=JSON.parse(require("fs").readFileSync(0)); `TuronAdmin-${c.version}-${c.android.versionCode}`')

# Passwords go through the environment, not the command line.
export ORG_GRADLE_PROJECT_turonStore="$KEYSTORE" ORG_GRADLE_PROJECT_turonPassword="$KEYSTORE_PASSWORD"
cat >> android/app/build.gradle <<'G'

android {
    signingConfigs { turon { storeFile file(turonStore); storePassword turonPassword; keyAlias 'turon-admin'; keyPassword turonPassword } }
    buildTypes { release { signingConfig signingConfigs.turon } }
}
G
(cd android && ./gradlew assembleRelease --no-daemon --console=plain \
  -PreactNativeArchitectures="$ABIS" -Pexpo.useLegacyPackaging=true \
  -Pandroid.enableMinifyInReleaseBuilds=true -Pandroid.enableShrinkResourcesInReleaseBuilds=true)

mkdir -p dist-apk
cp android/app/build/outputs/apk/release/app-release.apk "dist-apk/$NAME.apk"
TOOLS=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$TOOLS/apksigner" verify --print-certs "dist-apk/$NAME.apk" | head -2
ls -lh "dist-apk/$NAME.apk"
