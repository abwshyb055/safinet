#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

command -v npm >/dev/null 2>&1 || { echo 'خطأ: يلزم تثبيت Node.js وnpm.'; exit 1; }
command -v java >/dev/null 2>&1 || { echo 'خطأ: يلزم تثبيت JDK 21 وتحديد JAVA_HOME.'; exit 1; }
[ -n "${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}" ] || { echo 'خطأ: لم يتم تحديد ANDROID_HOME أو ANDROID_SDK_ROOT.'; exit 1; }

node scripts/android-preflight.mjs
npm install
if [ ! -d android ]; then npx cap add android; fi
npx cap sync android
cd android
if [ -x ./gradlew ]; then ./gradlew assembleDebug; else echo 'خطأ: Gradle Wrapper غير موجود؛ أعد توليد منصة Android بواسطة Capacitor.'; exit 1; fi
APK='app/build/outputs/apk/debug/app-debug.apk'
[ -f "$APK" ] || { echo 'خطأ: لم يتم العثور على APK بعد البناء.'; exit 1; }
echo "نجح البناء التجريبي: android/$APK"
