#!/usr/bin/env bash
# DF-3 demo: make a tiny git project, change it like an agent would,
# then review the changes three ways. Run from the DF-3 repo root:
#   bash examples/demo.sh
set -euo pipefail

DF3="$(cd "$(dirname "$0")/.." && pwd)/bin/df3.js"
DEMO="$(mktemp -d)"
cd "$DEMO"
git init -q -b main
git config user.email demo@example.com
git config user.name "DF-3 Demo"
mkdir src
printf 'one\ntwo\nthree\n' > src/app.js
printf '# demo\n' > README.md
git add . && git commit -qm init

node "$DF3" snapshot before-agent

# Simulate an agent run:
printf 'one\nTWO\nthree\nfour\n' > src/app.js
printf 'export const auth = true;\n' > src/auth.js
printf 'scratch notes\n' > notes.txt

echo "=== df3 status ==="
node "$DF3" status
echo
echo "=== df3 diff src/app.js ==="
node "$DF3" diff src/app.js
echo
echo "=== df3 compare before-agent ==="
node "$DF3" compare before-agent
echo
echo "Demo project left at: $DEMO"
echo "Try the web viewer:  node $DF3 serve --root $DEMO"
