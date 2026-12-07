#!/bin/bash
# Checks the offline copy and automatic updates in a real browser (headless Google Chrome on a Mac).
# The in-app preview browser can't run service workers, so this is the test for sw.js.
#   ./test-updates.sh
# It copies the app to a temporary folder, adds two test-only scripts there, and serves it on
# port 8765. Nothing in the repo or in any real browser profile is touched.
set -u
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
REPO="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"; APP="$TMP/app"; PROFILE="$TMP/profile"; LOG="$TMP/server.log"
PORT=8765; DEBUG=9765; fails=0; mark=0

cleanup() { [ -n "${CHROME_PID:-}" ] && { kill "$CHROME_PID"; wait "$CHROME_PID"; } 2>/dev/null; [ -n "${SERVER_PID:-}" ] && kill "$SERVER_PID" 2>/dev/null; sleep 1; rm -rf "$TMP"; }
trap cleanup EXIT
[ -x "$CHROME" ] || { echo "Google Chrome is needed for this test."; exit 1; }

mkdir -p "$APP"
(cd "$REPO" && git ls-files | grep -v -E '^(tests\.|test-updates)' | while read -r f; do mkdir -p "$APP/$(dirname "$f")"; cp "$f" "$APP/$f"; done)

# Test-only: every half second, report the cached versions and the message on screen to the server log.
cat > "$APP/report.js" <<'EOF'
(async () => {
  for (let n = 0; n < 16; n++) {
    await new Promise(r => setTimeout(r, 500));
    const k = await caches.keys(), t = document.querySelector('#toast.show')?.textContent || '';
    fetch('/report?caches=' + encodeURIComponent(k.join(',')) + '&toast=' + encodeURIComponent(t)).catch(() => {});
  }
})();
EOF
# Test-only: start or finish a workout from the address.
cat > "$APP/hooks.js" <<'EOF'
(async () => {
  await new Promise(r => setTimeout(r, 400));
  if (location.search === '?start' && !active()) await startWorkout(null);
  if (location.search === '?finish' && active()) { const s = active(); s.status = 'done'; await saveSession(s); go('#today'); }
})();
EOF
sed -i '' 's|<script src="app.js"></script>|<script src="app.js"></script><script src="report.js"></script><script src="hooks.js"></script>|' "$APP/index.html"
VERSION=$(grep -o "^const VERSION = '[^']*'" "$APP/sw.js" | cut -d"'" -f2)
deploy() { sed -i '' "s/^const VERSION = '[^']*'/const VERSION = '$1'/" "$APP/sw.js"; }

(cd "$APP" && exec python3 -m http.server $PORT --bind 127.0.0.1 > "$LOG" 2>&1) & SERVER_PID=$!
"$CHROME" --headless=new --no-first-run --no-default-browser-check --disable-gpu --user-data-dir="$PROFILE" --remote-debugging-port=$DEBUG about:blank >/dev/null 2>&1 & CHROME_PID=$!
for _ in $(seq 30); do curl -s "http://127.0.0.1:$DEBUG/json/version" >/dev/null && break; sleep 0.3; done

open_tab() { curl -s -X PUT "http://127.0.0.1:$DEBUG/json/new?http://localhost:$PORT/${1:-}" | python3 -I -c 'import sys,json; print(json.load(sys.stdin)["id"])'; }
close_tab() { curl -s "http://127.0.0.1:$DEBUG/json/close/$1" >/dev/null; }
# Reports since the last call, one line each: "<caches>|<toast>"
reports() { grep -ao 'GET /report?[^ ]*' "$LOG" | tail -n +$((mark + 1)) > "$TMP/new"; mark=$((mark + $(wc -l < "$TMP/new"))); python3 -I -c '
import sys, urllib.parse as u
for l in open(sys.argv[1]):
    q = dict(u.parse_qsl(l.split("?", 1)[1].strip())); print(q.get("caches", "") + "|" + q.get("toast", ""))' "$TMP/new"; }
check() { if [ -n "$R" ] && eval "$2"; then echo "  ✓ $1"; else echo "  ✗ $1"; fails=$((fails + 1)); fi; }

echo "First open installs the offline copy"
T=$(open_tab); sleep 6; close_tab "$T"; R=$(reports)
check "version $VERSION is cached" '[[ "$R" == *"training-log-v$VERSION"* ]]'
check "no update message" '[[ "$R" != *"Updated"* ]]'

echo "A new version installs by itself"
deploy "$VERSION-next1"; T=$(open_tab); sleep 7; close_tab "$T"; R=$(reports)
check "new version downloaded and switched on" '[[ "$(tail -1 <<< "$R")" == "training-log-v$VERSION-next1|"* ]]'
check "old copy removed" '[[ "$(tail -1 <<< "$R")" != *"training-log-v$VERSION,"* ]]'
check "says it updated" '[[ "$R" == *"Updated to the latest version"* ]]'

echo "During a workout the update waits, then installs when the workout is finished"
A=$(open_tab '?start'); sleep 5; reports >/dev/null
deploy "$VERSION-next2"; B=$(open_tab); sleep 6; R=$(reports)
check "downloaded but not switched on mid-workout" '[[ "$(tail -1 <<< "$R")" == *"-next1"*"-next2"* ]]'
check "no reload mid-workout" '[[ "$R" != *"Updated"* ]]'
C=$(open_tab '?finish'); sleep 7; R=$(reports)
check "switched on after the workout" '[[ "$(tail -1 <<< "$R")" == "training-log-v$VERSION-next2|"* ]]'
check "says it updated" '[[ "$R" == *"Updated to the latest version"* ]]'
close_tab "$A"; close_tab "$B"; close_tab "$C"

echo "Works with no network"; R=offline
kill "$SERVER_PID"; wait "$SERVER_PID" 2>/dev/null; SERVER_PID=
OFF=$(curl -s -X PUT "http://127.0.0.1:$DEBUG/json/new?http://localhost:$PORT/" ); sleep 3
TITLE=$(curl -s "http://127.0.0.1:$DEBUG/json/list" | python3 -I -c 'import sys,json; print([t["title"] for t in json.load(sys.stdin) if t["type"] == "page" and str(sys.argv[1]) in t["url"]])' "$PORT")
check "app opens from the offline copy" '[[ "$TITLE" == *"Training Log"* ]]'

echo; if [ $fails -eq 0 ]; then echo "All update checks passed"; else echo "$fails update checks failed"; fi
exit $fails
