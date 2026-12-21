#!/bin/bash
set -euo pipefail
: "${SDK_TOOLS:?Set SDK_TOOLS to build-tools 35}" "${ANDROID_JAR:?Set ANDROID_JAR to platform 35 android.jar}" "${ECJ:?Set ECJ to ecj.jar}" "${BELL_KEYSTORE:?Use a private signing keystore path}" "${BELL_PASSWORD:?Set the keystore password}"
out=$(mktemp -d)
mkdir -p "$out"/{classes,assets,dex}
node android/package.mjs "$out/assets/index.html"
java -jar "$ECJ" -8 -proc:none -warn:none -bootclasspath "$ANDROID_JAR" -d "$out/classes" android/MainActivity.java
"$SDK_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out"/classes/in/openingbell/dashboard/*.class
"$SDK_TOOLS/aapt" package -f -M android/AndroidManifest.xml -S android/res -A "$out/assets" -I "$ANDROID_JAR" -F "$out/base.apk"
(cd "$out/dex"; zip -q "$out/base.apk" classes.dex)
"$SDK_TOOLS/zipalign" -f 4 "$out/base.apk" "$out/aligned.apk"
if [ ! -f "$BELL_KEYSTORE" ]; then
 keytool -genkeypair -keystore "$BELL_KEYSTORE" -storepass:env BELL_PASSWORD -keypass:env BELL_PASSWORD -alias openingbell -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Opening Bell Private Preview" -noprompt
fi
"$SDK_TOOLS/apksigner" sign --ks "$BELL_KEYSTORE" --ks-pass env:BELL_PASSWORD --ks-key-alias openingbell --out "$1" "$out/aligned.apk"
"$SDK_TOOLS/apksigner" verify --verbose "$1"
"$SDK_TOOLS/aapt" dump badging "$1" |head -12 || true
