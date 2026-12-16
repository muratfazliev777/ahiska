#!/bin/bash
# Снимки экрана демо-данных на симуляторе iPhone 17 Pro Max
set -e
APP="$1"; OUT="$2"; mkdir -p "$OUT"
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
d=json.load(sys.stdin)["devices"]
c=[x for rt,v in sorted(d.items()) if "iOS" in rt for x in v if x["name"]=="iPhone 17 Pro Max"]
print(c[-1]["udid"])')
echo "Simulator $UDID"
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 || true
xcrun simctl ui "$UDID" appearance dark || true
xcrun simctl install "$UDID" "$APP"
shot() {
  name="$1"; shift
  xcrun simctl launch --terminate-running-process "$UDID" app.liquidfinance.ios -demoData "$@" >/dev/null
  sleep 7
  xcrun simctl io "$UDID" screenshot "$OUT/$name.png" >/dev/null
  echo "shot $name"
}
shot 1-home -tab home
shot 2-transactions -tab tx
shot 3-analytics -tab analytics
shot 4-debts -tab debts
shot 5-capital -tab capital
shot 6-add -tab home -sheet tx
shot 7-settings -tab home -sheet settings
xcrun simctl terminate "$UDID" app.liquidfinance.ios || true
