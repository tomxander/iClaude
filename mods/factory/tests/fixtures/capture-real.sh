#!/bin/bash
# Runs scripts/capture.mjs against a real browser, which the test kit can't.
#
#   tests/fixtures/capture-real.sh [browser]
#
# Prints what was read of the recipe at both widths, then checks that a hostile
# mockup gets nothing, that failures are told, that nothing is left behind, and
# that getting a page ready to be read does not change how it looks, and that
# its parts and faults are told as they are.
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
# In the background, for `$!` to be the script itself and not a shell around it.
start() { node "$script" "$browser" "$@" >/dev/null 2>&1 & }
is_ended() { ! pgrep -f "user-data-dir=$TMPDIR" >/dev/null; }
is_clean() { [ -z "$(ls -A "$TMPDIR")" ] && is_ended; }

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

# Getting a page ready changes nothing that a person would see.
cp -r "$here/mockups/four" "$work/four"
untouched() { # <file> <width> <state>
  local told
  told=$(node "$here/untouched.mjs" "$browser" "$@" 2>&1)
  local status=$?
  echo "      $told"
  return $status
}
for width in 390 1440; do
  for screen in design/screens/recipe design/screens/parts four/screens/booking \
    four/screens/essay four/screens/harbour four/screens/market; do
    check "$screen looks the same once ready, at $width px" \
      untouched "$work/$screen.html" $width default
  done
  for state in default empty loading error; do
    check "rails end where they should: $state, at $width px" \
      untouched "$work/design/screens/rail.html" $width $state
    # The same on a page with no border-box reset, where a rail has a width,
    # padding and a border of its own: it is as wide after as before.
    check "and keep their width: $state, at $width px" \
      untouched "$work/design/screens/rail-plain.html" $width $state
  done
done
check 'another state looks the same once ready' untouched "$recipe" 390 empty

# What can be picked of a page, and what is out of place on it.
if ! node "$here/pieces-real.mjs" "$browser"; then failed=1; fi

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

node "$script" /bin/false "$recipe" 390 default nopng >/dev/null 2>"$work/why"
status=$?
check "a browser that does not start is the machine's fault: $(tail -1 "$work/why")" test $status = 2
check 'nothing is left behind by any of these' is_clean

# Stopped at every stage of its start.
for wait in 0.05 0.1 0.15 0.2 0.3 0.45 0.7; do
  start "$recipe" 390 default nopng
  stopped=$!
  sleep $wait
  kill -TERM "$stopped" 2>/dev/null
  wait "$stopped" 2>/dev/null
  check "nothing is left behind when stopped after $wait s" is_clean
done

# Killed outright: Chrome goes by itself, and the next run takes the folder.
start "$recipe" 390 default nopng
killed=$!
until ls "$TMPDIR"/factory-chrome-*/profile/Default >/dev/null 2>&1; do sleep 0.02; done
kill -KILL "$killed"
wait "$killed" 2>/dev/null
sleep 1.5
check 'Chrome ends when the script is killed' is_ended
# Whose they are: nobody's, in use, of another list of processes, told by a
# link, by a pipe nobody writes to, and by far too much.
space=$(readlink /proc/self/ns/pid || true)
gone="{\"host\":\"$(hostname)\",\"space\":\"$space\",\"pids\":[$killed]}"
mkdir "$TMPDIR/factory-chrome-nobody"
for name in aaaaaa bbbbbb cccccc dddddd eeeeee ffffff; do mkdir "$TMPDIR/factory-chrome-$name"; done
echo "${gone/$killed/$$}" >"$TMPDIR/factory-chrome-bbbbbb/owner.json"
echo "{\"host\":\"$(hostname)\",\"space\":\"pid:[1]\",\"pids\":[$killed]}" >"$TMPDIR/factory-chrome-cccccc/owner.json"
echo "$gone" >"$work/gone.json"
ln -s "$work/gone.json" "$TMPDIR/factory-chrome-dddddd/owner.json"
mkfifo "$TMPDIR/factory-chrome-eeeeee/owner.json"
{ echo "$gone"; head -c 100000 /dev/zero | tr '\0' ' '; } >"$TMPDIR/factory-chrome-ffffff/owner.json"
start "$recipe" 390 default nopng
swept=$!
for _ in $(seq 100); do kill -0 "$swept" 2>/dev/null || break; sleep 0.1; done
check 'the sweep waits for no pipe' bash -c "! kill -0 $swept 2>/dev/null"
kill -KILL "$swept" 2>/dev/null
wait "$swept" 2>/dev/null
check 'the next run takes what it left, and no folder in use or of others' \
  test "$(ls "$TMPDIR" | tr '\n' ' ')" = 'factory-chrome-aaaaaa factory-chrome-bbbbbb factory-chrome-cccccc factory-chrome-dddddd factory-chrome-eeeeee factory-chrome-ffffff factory-chrome-nobody '
rm -rf "$TMPDIR"/factory-chrome-*

# A page with far too much on it.
node -e '
  const words = "word ".repeat(3_900_000)
  console.log(`<section data-state="default"><p style="width:300px">${words}</p></section>`)
' >"$work/design/screens/long.html"
start "$work/design/screens/long.html" 390 default nopng
stopped=$!
sleep 9
began=$(date +%s%N)
kill -TERM "$stopped" 2>/dev/null
wait "$stopped" 2>/dev/null
took=$((($(date +%s%N) - began) / 1000000))
check "a page with too much on it stops when told, in $took ms" test "$took" -lt 5000
began=$(date +%s)
capture "$work/design/screens/long.html" 390 default nopng >/dev/null 2>"$work/why"
took=$(($(date +%s) - began))
check "and by itself in time, after $took s: $(tail -1 "$work/why" | cut -c1-80)" test "$took" -le 30
check 'nothing is left behind' is_clean

exit $failed
