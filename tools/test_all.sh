#!/bin/sh
# Every check a change must pass before tools/stamp.sh, in one command (the list in docs/context/NEXT_SESSION.md, "Checks after every merge").
#   sh tools/test_all.sh           names, parse, load, the 3D page, then every tools/test_*.js
#   sh tools/test_all.sh --bot     the same, then a short balance bot run (one seed a gate); use it when balance or levelling changed
# Prints one line a check and ends with ALL PASS or the list of what failed. Exit code 0 only when everything passed.
# Node and python3 only; nothing is installed, no window opens, no sound plays. New test files are picked up by name.
cd "$(dirname "$0")/.." || exit 1
failed=""
note() { printf '%-28s %s\n' "$1" "$2"; }

if out=$(sh tools/check_names.sh 2>&1); then note names ok; else note names FAIL; echo "$out"; failed="$failed names"; fi

bad=""
for f in js/*.js 3d/render3d.js; do node --check "$f" 2>/dev/null || bad="$bad $f"; done
if [ -z "$bad" ]; then note parse ok; else note parse "FAIL:$bad"; failed="$failed parse"; fi

if out=$(node -e "require('./tools/lib/headless.js').createGame()" 2>&1); then note load ok; else note load FAIL; echo "$out" | tail -3; failed="$failed load"; fi

# The 3D page is generated from index.html: rebuild it and see that nothing changed. A stale copy is put back, so this check never edits the tree.
keep=$(mktemp) && cp 3d/index.html "$keep"
trap 'cp "$keep" 3d/index.html; rm -f "$keep"; exit 1' INT TERM # stopped half way: the page is still put back
if python3 tools/sync3d.py >/dev/null 2>&1 && cmp -s 3d/index.html "$keep"; then note 3d-page "in step with index.html"
else note 3d-page "FAIL: 3d/index.html is not what tools/sync3d.py builds (run tools/stamp.sh)"; failed="$failed 3d-page"; fi
cp "$keep" 3d/index.html; rm -f "$keep"; trap - INT TERM

n=0
for f in tools/test_*.js; do
  n=$((n + 1)); name=$(basename "$f" .js)
  out=$(nice node "$f" 2>&1); code=$?
  last=$(printf '%s\n' "$out" | tail -1)
  case "$code:$last" in
    0:PASS*) note "$name" "$last" ;;
    *) note "$name" "FAIL (exit $code)"; printf '%s\n' "$out" | tail -5 | sed 's/^/    /'; failed="$failed $name" ;;
  esac
done

if [ "$1" = "--bot" ]; then
  if out=$(nice node tools/balance_bot.js --seeds 1 2>&1); then note balance_bot "ran clean (read the table with: node tools/balance_bot.js)"
  else note balance_bot FAIL; printf '%s\n' "$out" | tail -5 | sed 's/^/    /'; failed="$failed balance_bot"; fi
fi

if [ -z "$failed" ]; then echo "ALL PASS ($n test files)"; else echo "FAILED:$failed"; exit 1; fi
