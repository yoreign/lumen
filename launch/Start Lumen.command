#!/bin/sh
# Runs in the foreground. The portable ZIP puts this script next to serve.mjs.
CDPATH= cd "$(dirname "$0")" || exit 1
if [ -f serve.py ] && [ -f ../serve.mjs ]; then cd .. || exit 1; fi

if [ ! -f dist/index.html ] || [ ! -f serve.mjs ] || [ ! -f launch/serve.py ]; then
  echo 'Extract all of Lumen-local.zip before launching. In source, run npm run build first.' >&2
  exit 1
fi

if command -v node >/dev/null 2>&1 &&
  node -e 'var v = process.versions.node.split("."); process.exit(+v[0] > 22 || (+v[0] === 22 && +v[1] >= 18) ? 0 : 1)' 2>/dev/null
then
  exec node serve.mjs
fi
# macOS may offer to install developer tools when its Python stub runs.
python=$(command -v python3 || :)
if [ -n "$python" ] && { [ "$python" != /usr/bin/python3 ] ||
  [ ! -x /usr/bin/xcode-select ] || /usr/bin/xcode-select -p >/dev/null 2>&1; }; then
  exec "$python" -IS launch/serve.py
fi

echo 'Lumen needs an existing copy of Node.js 22.18+ or Python 3.8+. See docs/portable.md.' >&2
exit 1
