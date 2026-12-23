#!/usr/bin/env bash
# Сборка APK. Ubuntu 24.04 (или WSL), один раз:
#   sudo apt-get install -y aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 openjdk-17-jdk-headless
# и Node.js 22. Затем: ./build.sh
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD; B=$ROOT/build
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
VER=$(tr -d '[:space:]' < version.txt)
[[ $VER =~ ^([0-9]+)\.([0-9]{1,2})\.([0-9]{1,2})$ ]] || { echo "version.txt: нужен вид 2.0.0"; exit 1; }
CODE=$((10#${BASH_REMATCH[1]}*10000 + 10#${BASH_REMATCH[2]}*100 + 10#${BASH_REMATCH[3]}))
[ -f android/release.keystore ] || { echo "Нет android/release.keystore (ключ подписи)"; exit 1; }
rm -rf "$B"; mkdir -p "$B"/{web,gen,classes,assets} dist

echo "1/4 веб-часть"
cp -r webapp/. "$B/web/"; rm -rf "$B/web/node_modules" "$B/web/dist"
node native-web/patch.mjs "$B/web"
(cd "$B/web" && npm install --legacy-peer-deps --no-audit --no-fund --silent && npx vite build)
cp -r "$B/web/dist" "$B/assets/web"

echo "2/4 ресурсы"
aapt package -f -m -J "$B/gen" -M android/AndroidManifest.xml -S android/res -I $JAR \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "$CODE" --version-name "$VER"

echo "3/4 код"
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath $JAR -d "$B/classes" \
  $(find android/java "$B/gen" -name '*.java') 2> >(grep -v -e 'Picked up' -e 'deprecat' >&2)
dalvik-exchange --dex --min-sdk-version=26 --output="$B/classes.dex" "$B/classes"

echo "4/4 упаковка и подпись"
aapt package -f -M android/AndroidManifest.xml -S android/res -A "$B/assets" -I $JAR \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "$CODE" --version-name "$VER" -F "$B/unsigned.apk"
(cd "$B" && aapt add -f unsigned.apk classes.dex >/dev/null)
zipalign -f 4 "$B/unsigned.apk" "$B/aligned.apk"
OUT=dist/TvGU-Pulse-$VER.apk
apksigner sign --ks android/release.keystore --ks-pass pass:tversupulse --ks-key-alias pulse --out "$OUT" "$B/aligned.apk"
rm -f "$OUT.idsig"
echo "Готово: $OUT"
