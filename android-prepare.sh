#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v npm >/dev/null 2>&1; then echo 'npm is required'; exit 1; fi
npm install
if [ ! -d android ]; then npx cap add android; fi
npx cap sync android
printf '\nAndroid project prepared. Open it with: npx cap open android\n'
