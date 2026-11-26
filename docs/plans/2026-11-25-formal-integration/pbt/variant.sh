# Sourced by run.sh and check.sh. make_run_copy <src-dir> <dest-dir> <ABLE_TO_FAIL> <CLOSE_DONT_SAVE> [MODEL_OBS]
# [FOCUS] copies the spec modules (not *.check.ts) and sets the run switches in the copy's config.ts. Switch values:
# true | false (MODEL_OBS defaults to false); FOCUS is a comma list of catalog action names (default empty). The
# copy gets observe-dom.js next to modelObs.ts, whose import is rewritten to it (the run copy lives elsewhere).
OBSERVE_DOM_REL="../../../../skills/qa-test-plan/references/models/report-editor/observe-dom.js"

# chipX,undoRedo -> ["chipX", "undoRedo"]
focus_literal() {
  local list="$1" out="" n names
  if [ -n "$list" ]; then
    IFS=',' read -r -a names <<<"$list"
    for n in "${names[@]}"; do out="$out${out:+, }\"$n\""; done
  fi
  echo "[$out]"
}

make_run_copy() {
  local src="$1" dest="$2" atf="$3" cds="$4" mobs="${5:-false}" focus="${6:-}" f lit
  for f in "$atf" "$cds" "$mobs"; do
    case "$f" in true | false) ;; *)
      echo "make_run_copy: switches must be true or false (got '$atf' '$cds' '$mobs')" >&2; return 2 ;;
    esac
  done
  mkdir -p "$dest"
  for f in "$src"/*.ts; do
    case "$(basename "$f")" in *.check.ts) continue ;; esac
    cp "$f" "$dest/"
  done
  cp "$src/$OBSERVE_DOM_REL" "$dest/observe-dom.js" || return 2
  sed -i.bak -e "s#from \"$OBSERVE_DOM_REL\"#from \"./observe-dom.js\"#" "$dest/modelObs.ts"
  lit="$(focus_literal "$focus")"
  sed -E -i.bak \
    -e "s/^(export const ABLE_TO_FAIL = )(true|false);/\\1${atf};/" \
    -e "s/^(export const CLOSE_DONT_SAVE = )(true|false);/\\1${cds};/" \
    -e "s/^(export const MODEL_OBS = )(true|false);/\\1${mobs};/" \
    -e "s/^(export const FOCUS: string\\[\\] = ).*;/\\1${lit};/" "$dest/config.ts"
  rm -f "$dest/config.ts.bak" "$dest/modelObs.ts.bak"
  grep -q "^export const ABLE_TO_FAIL = ${atf};" "$dest/config.ts" &&
    grep -q "^export const CLOSE_DONT_SAVE = ${cds};" "$dest/config.ts" &&
    grep -q "^export const MODEL_OBS = ${mobs};" "$dest/config.ts" &&
    grep -qF "export const FOCUS: string[] = ${lit};" "$dest/config.ts" &&
    grep -q 'from "./observe-dom.js"' "$dest/modelObs.ts"
}
