#!/bin/zsh
# Runs every test at once. Silent: browsers are headless and muted.
cd "${0:A:h}/.."; export MODULES="${MODULES:-$PWD/../Maths Revision Website/node_modules}"; export PGLITE="$MODULES/@electric-sql/pglite/dist/index.js"; mkdir -p tests/out
node tools/serve.mjs 5865 > tests/out/serve.log 2>&1 & S=$!; sleep 0.7
node --test tests/lib.test.mjs > tests/out/lib.log 2>&1 & A=$!
node --test tests/rules.test.mjs > tests/out/rules.log 2>&1 & B=$!
node tests/ui.mjs chromium > tests/out/chromium.log 2>&1 & C=$!
node tests/ui.mjs webkit > tests/out/webkit.log 2>&1 & D=$!
wait $A $B $C $D; kill $S 2>/dev/null
for f in lib rules chromium webkit; do echo "== $f"; grep -E "^(✔|✖|ok|FAIL|     )|Error" tests/out/$f.log; done
