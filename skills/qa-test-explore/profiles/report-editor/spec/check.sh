#!/usr/bin/env bash
# Offline checks for the T3.2 spec; no browser, no environment.
# 1. tsc --noEmit (strict) over spec.ts and exports.check.ts against the @antithesishq/bombadil 0.8.0 types, which
#    are installed into TYPES_DIR (outside the repo; the repo's package.json is not touched).
# 2. Bombadil's own load for three switch settings (default, ABLE_TO_FAIL, CLOSE_DONT_SAVE): test-external bundles
#    and evaluates the spec before it connects, so pointing it at a closed local port (9) stops it right after the
#    load. "failed to get web_socket_remote_debugger URL" means the spec loaded; anything else is a spec error.
# Usage: bash check.sh            Env: TYPES_DIR (default ${TMPDIR:-/tmp}/bombadil-types-0.8.0), BOMBADIL.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$HERE/variant.sh"
TYPES_DIR="${TYPES_DIR:-${TMPDIR:-/tmp}/bombadil-types-0.8.0}"
BOMBADIL="${BOMBADIL:-bombadil}"
PKG="$TYPES_DIR/node_modules/@antithesishq/bombadil"
fail=0

if [ ! -f "$PKG/package.json" ] || [ ! -x "$TYPES_DIR/node_modules/.bin/tsc" ]; then
  mkdir -p "$TYPES_DIR"
  npm install --prefix "$TYPES_DIR" --no-audit --no-fund @antithesishq/bombadil@0.8.0 typescript@5 >/dev/null || exit 1
fi
cat > "$TYPES_DIR/tsconfig.t32.json" <<JSON
{
  "compilerOptions": {
    "strict": true, "noEmit": true, "target": "ES2022", "module": "ESNext", "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"], "allowImportingTsExtensions": true, "skipLibCheck": true, "allowJs": true,
    "baseUrl": "$TYPES_DIR",
    "paths": {
      "@antithesishq/bombadil": ["$PKG/dist/index.d.ts"],
      "@antithesishq/bombadil/*": ["$PKG/dist/*.d.ts", "$PKG/dist/*/index.d.ts"]
    }
  },
  "files": ["$HERE/spec.ts", "$HERE/exports.check.ts"]
}
JSON
if "$TYPES_DIR/node_modules/.bin/tsc" -p "$TYPES_DIR/tsconfig.t32.json"; then echo "[check] tsc: ok"; else echo "[check] tsc: FAILED"; fail=1; fi

load_check() {
  local name="$1" atf="$2" cds="$3" mobs="${4:-false}" focus="${5:-}" save="${6:-false}" copies="${7:-}" folder="${8:-}" prefix="${9:-}" tuning="${10:-}" dir out
  dir="$(mktemp -d)"
  make_run_copy "$HERE" "$dir/spec" "$atf" "$cds" "$mobs" "$focus" "$save" "$copies" "$folder" "$prefix" "$tuning" || { echo "[check] load $name: copy FAILED"; fail=1; return; }
  out="$(cd "$dir/spec" && "$BOMBADIL" browser test-external --remote-debugger http://127.0.0.1:9 --time-limit 3s \
    --output-path "$dir/run.bin" http://127.0.0.1:9/ spec.ts 2>&1)"
  if grep -q "failed to get web_socket_remote_debugger URL" <<<"$out"; then echo "[check] load $name: ok"
  else echo "[check] load $name: FAILED"; echo "$out" | head -20; fail=1; fi
  rm -rf "$dir"
}
load_check default false false
load_check able-to-fail true false
load_check close-dont-save false true
load_check model-obs-focus false false true chipX,removeAll,undoRedo
# X4 save fence (qa-test-explore): Save on, one run copy, a run folder and a prefix.
load_check save-on false false false "" true AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA 20261127-0300-r1 XPL_20261127-0300-r1 '{"xReady":313}'
exit "$fail"
