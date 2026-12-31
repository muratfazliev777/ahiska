#!/bin/bash
# Из неподписанного архива делаем IPA для 3uTools / Sideloadly / AltStore.
# Подпись «-» (ad-hoc) нужна лишь затем, чтобы внутри остались entitlements (App Group для виджета) —
# 3uTools всё равно переподпишет приложение вашим Apple ID.
set -e
ARCHIVE="$1"; OUT="$2"; mkdir -p "$OUT"
APP="$ARCHIVE/Products/Applications/LiquidFinance.app"
WORK=$(mktemp -d)
sign() { codesign -f -s - --timestamp=none --generate-entitlement-der "$@"; }

mkdir -p "$WORK/full/Payload" && cp -R "$APP" "$WORK/full/Payload/"
FAPP="$WORK/full/Payload/LiquidFinance.app"
for fw in "$FAPP"/Frameworks/*; do [ -e "$fw" ] && sign "$fw"; done
sign --entitlements Widget/LiquidFinanceWidget.entitlements "$FAPP/PlugIns/LiquidFinanceWidget.appex"
sign --entitlements App/LiquidFinance.entitlements "$FAPP"
(cd "$WORK/full" && zip -qry "$OUT/LiquidFinance.ipa" Payload)

# «Лёгкая» версия без виджета: занимает 1 App ID вместо 2 у бесплатного Apple ID
mkdir -p "$WORK/lite/Payload" && cp -R "$APP" "$WORK/lite/Payload/"
LAPP="$WORK/lite/Payload/LiquidFinance.app"
rm -rf "$LAPP/PlugIns"
for fw in "$LAPP"/Frameworks/*; do [ -e "$fw" ] && sign "$fw"; done
sign "$LAPP"
(cd "$WORK/lite" && zip -qry "$OUT/LiquidFinance-lite.ipa" Payload)
ls -la "$OUT"
codesign -d --entitlements :- "$FAPP" || true
