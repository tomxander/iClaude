#!/bin/bash
# Runs scripts/capture.mjs against a real browser, which the test kit can't.
#
#   tests/fixtures/capture-real.sh [browser]
#
# Prints what was read of the recipe at both widths, then checks that a hostile
# mockup gets nothing, that failures are told, and that nothing is left behind.
set -u
here=$(cd "$(dirname "$0")" && pwd)
script="$here/../../scripts/capture.mjs"
browser=${1:-google-chrome}
# Its own temporary folder, for what is left behind to be seen.
work=$(mktemp -d)
export TMPDIR="$work/tmp"
mkdir "$TMPDIR"
failed=0
server=

trap '[ -n "$server" ] && kill "$server"; rm -rf "$work"' EXIT

check() { # <what> <command...>
  local what=$1
  shift
  if "$@"; then echo "ok    $what"; else echo "FAIL  $what"; failed=1; fi
}
capture() { node "$script" "$browser" "$@"; }
is_clean() { [ -z "$(ls -A "$TMPDIR")" ] && ! pgrep -f "user-data-dir=$TMPDIR" >/dev/null; }

cp -r "$here/mockups/design" "$work/design"
recipe="$work/design/screens/recipe.html"

for width in 390 1440; do
  capture "$recipe" $width default png >"$work/$width.json"
  check "recipe at $width px" node -e '
    const read = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))
    const count = {}
    for (const { k } of read.paint) count[k] = (count[k] ?? 0) + 1
    console.log(`      ${read.w} x ${read.h}`, JSON.stringify(count), `png ${read.png.length}`)
    const has = words => read.paint.some(({ s }) => s === words)
    process.exit(count.svg === 1 && has("Start cooking") && has("Add a note") ? 0 : 1)
  ' "$work/$width.json"
done

# The hostile page, with a server that writes down whoever calls it.
node -e '
  const server = require("http").createServer((request, answer) => {
    console.log(request.url)
    answer.end()
  })
  server.on("connection", () => console.log("called"))
  server.listen(0, "127.0.0.1", () => require("fs").writeFileSync(process.argv[1], String(server.address().port)))
' "$work/port" >"$work/calls" &
server=$!
until [ -s "$work/port" ]; do sleep 0.05; done

hostile="$work/design/screens/hostile.html"
sed -i.bak "s#OUTSIDE#http://127.0.0.1:$(cat "$work/port")#g; s#DESIGN#$work/design#g" "$hostile"
echo '.probe { color: rgb(9, 9, 9) !important }' >"$work/outside.css"
ln -s ../outside.css "$work/design/linked.css"
echo '.probe { color: rgb(1, 2, 3) }' >>"$work/design/tokens.css"
capture "$hostile" 390 default nopng >"$work/hostile.json"
sleep 0.5
check 'the hostile page is read' grep -q '"s":"Probe"' "$work/hostile.json"
check "the design's own file is loaded, none outside" grep -q 'rgb(1, 2, 3)' "$work/hostile.json"
check 'nobody was called' test ! -s "$work/calls"
check 'no script ran, and none is copied' bash -c "! grep -qE 'RAN|<script|onload|onclick|javascript|foreignObject|127\\.0' '$work/hostile.json'"

capture "$recipe" 390 error nopng >/dev/null 2>"$work/why"
check "a missing state is told: $(tail -1 "$work/why")" grep -q 'data-state="error"' "$work/why"

capture "$recipe" 390 default nopng >/dev/null 2>&1 &
stopped=$!
sleep 0.4
kill -TERM "$stopped"
wait "$stopped" 2>/dev/null
sleep 0.3
check 'nothing is left behind' is_clean

exit $failed
