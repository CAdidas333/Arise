#!/bin/sh
# One muted frame of the real game: tools/shots/shoot.sh <repo> <outdir> <name> <WxH> "shot=fight&gate=2" [2d]. First: python3 tools/serve.py 8768. Scenes are in setup.js. An upright phone is 500x1083 (Chrome goes no narrower). CHROME (the browser), GL (its graphics flags), SECS (the time limit), PORT and BUDGET (virtual milliseconds) can be set from outside: on Linux CHROME=/path/to/chrome GL='--use-angle=swiftshader --enable-unsafe-swiftshader --no-sandbox' SECS=300. Delete the _shot* copies it leaves in the repo root.
R=$1; O=$2; N=$3; W=${4%x*}; H=${4#*x}; Q=$5; PG=${6:-3d}
SRC=$R/3d/index.html; [ "$PG" = 2d ] && SRC=$R/index.html
sed -e 's|<base href="../">||' -e "s|</body>|<script src=\"_shot_setup.js\"></script></body>|" "$SRC" > "$R/_shot_$PG.html"; cp "$(dirname "$0")/setup.js" "$R/_shot_setup.js"
CHROME=${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
perl -e 'alarm shift; exec @ARGV' ${SECS:-60} "$CHROME" --headless=new --mute-audio --no-first-run --no-default-browser-check --user-data-dir="$O/profile_$N" ${GL:---use-angle=metal} --hide-scrollbars --window-size=$W,$H --virtual-time-budget=${BUDGET:-2600} --run-all-compositor-stages-before-draw --screenshot="$O/$N.png" "http://127.0.0.1:${PORT:-8768}/_shot_$PG.html?$Q" >"$O/$N.log" 2>&1
[ -s "$O/$N.png" ] && echo "$N ok" || { echo "$N FAILED"; tail -2 "$O/$N.log"; }
