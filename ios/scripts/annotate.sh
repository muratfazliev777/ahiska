#!/bin/bash
# Превращает ошибки компиляции/тестов из лога xcodebuild в аннотации GitHub Actions
log="$1"; title="${2:-xcodebuild}"
out=$(mktemp -d)
grep -E "(error|fatal error|warning: unreachable)|XCTAssert|Test Case .* failed|\*\* (BUILD|TEST|ARCHIVE) FAILED" "$log" \
  | grep -vE "^note:|error: no such module 'XCTest'" \
  | sed -E "s|/Users/runner/work/[^ :]*/ios/||g" | awk '!seen[$0]++' | head -48 > "$out/errs.txt"
if [ ! -s "$out/errs.txt" ]; then tail -25 "$log" | sed -E "s|/Users/runner/work/[^ :]*/ios/||g" > "$out/errs.txt"; fi
split -l 8 "$out/errs.txt" "$out/chunk_"
for f in "$out"/chunk_*; do
  msg=$(sed -e 's/%/%25/g' -e 's/\r//g' "$f" | cut -c1-400 | awk '{printf "%s%%0A", $0}')
  echo "::error title=$title::$msg"
done
