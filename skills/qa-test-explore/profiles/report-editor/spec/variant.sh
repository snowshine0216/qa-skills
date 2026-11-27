# Sourced by run.sh and check.sh. make_run_copy <src-dir> <dest-dir> <ABLE_TO_FAIL> <CLOSE_DONT_SAVE> [MODEL_OBS]
# [FOCUS] [SAVE_ON COPIES RUN_FOLDER RUN_PREFIX] [TUNING] copies the spec modules (not *.check.ts) and sets the run switches in the copy's config.ts. Switch values:
# true | false (MODEL_OBS defaults to false); FOCUS is a comma list of catalog action names (default empty). The
# copy gets observe-dom.js next to modelObs.ts, whose import is rewritten to it (the run copy lives elsewhere).
OBSERVE_DOM_REL="../../../../qa-test-plan/references/models/report-editor/observe-dom.js"

# chipX,undoRedo -> ["chipX", "undoRedo"]
focus_literal() {
  local list="$1" out="" n names
  if [ -n "$list" ]; then
    IFS=',' read -r -a names <<<"$list"
    for n in "${names[@]}"; do out="$out${out:+, }\"$n\""; done
  fi
  echo "[$out]"
}

# X4 save switches (qa-test-explore): SAVE_ON true|false (default false, the pilot's "never Save"); COPIES a comma list
# of 32-hex run copy ids (required with SAVE_ON true); RUN_FOLDER the run folder's name and RUN_PREFIX the Save As name
# prefix ([A-Za-z0-9_.-], no quotes or spaces).
copies_literal() {
  local list="$1" out="" n ids
  if [ -n "$list" ]; then
    IFS=',' read -r -a ids <<<"$list"
    for n in "${ids[@]}"; do out="$out${out:+, }\"$n\""; done
  fi
  echo "[$out]"
}

save_args_ok() {
  local save="$1" copies="$2" folder="$3" prefix="$4" id ids
  case "$save" in true | false) ;; *) echo "make_run_copy: SAVE_ON must be true or false (got '$save')" >&2; return 2 ;; esac
  if [ -n "$copies" ]; then
    IFS=',' read -r -a ids <<<"$copies"
    for id in "${ids[@]}"; do [[ "$id" =~ ^[0-9A-Fa-f]{32}$ ]] || { echo "make_run_copy: run copy '$id' is not a 32-hex id" >&2; return 2; }; done
  fi
  [[ "$folder" =~ ^[A-Za-z0-9_.-]*$ ]] || { echo "make_run_copy: RUN_FOLDER may hold only A-Z a-z 0-9 _ . -" >&2; return 2; }
  [[ "$prefix" =~ ^[A-Za-z0-9_.-]*$ ]] || { echo "make_run_copy: RUN_PREFIX may hold only A-Z a-z 0-9 _ . -" >&2; return 2; }
  if [ "$save" = true ] && [ -z "$copies" ]; then echo "make_run_copy: SAVE_ON true needs at least one run copy" >&2; return 2; fi
  return 0
}

make_run_copy() {
  local src="$1" dest="$2" atf="$3" cds="$4" mobs="${5:-false}" focus="${6:-}" f lit
  local save="${7:-false}" copies="${8:-}" folder="${9:-}" prefix="${10:-}" tuning="${11:-}" clit
  [ -n "$tuning" ] || tuning='{}'
  save_args_ok "$save" "$copies" "$folder" "$prefix" || return 2
  # TUNING (loop B): a JSON object of generator name -> whole number, e.g. {"xReady":312}.
  [[ "$tuning" =~ ^\{(\"[A-Za-z]+\":[0-9]+(,\"[A-Za-z]+\":[0-9]+)*)?\}$ ]] || { echo "make_run_copy: TUNING must be {\"name\":number,...}" >&2; return 2; }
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
  clit="$(copies_literal "$copies")"
  sed -E -i.bak \
    -e "s/^(export const ABLE_TO_FAIL = )(true|false);/\\1${atf};/" \
    -e "s/^(export const CLOSE_DONT_SAVE = )(true|false);/\\1${cds};/" \
    -e "s/^(export const MODEL_OBS = )(true|false);/\\1${mobs};/" \
    -e "s/^(export const FOCUS: string\\[\\] = ).*;/\\1${lit};/" \
    -e "s/^(export const SAVE_ON = )(true|false);/\\1${save};/" \
    -e "s/^(export const RUN_COPIES: string\\[\\] = ).*;/\\1${clit};/" \
    -e "s/^(export const RUN_FOLDER = ).*;/\\1\"${folder}\";/" \
    -e "s/^(export const RUN_PREFIX = ).*;/\\1\"${prefix}\";/" \
    -e "s/^(export const TUNING: \\{ \\[k: string\\]: number \\} = ).*;/\\1${tuning};/" "$dest/config.ts"
  rm -f "$dest/config.ts.bak" "$dest/modelObs.ts.bak"
  grep -q "^export const ABLE_TO_FAIL = ${atf};" "$dest/config.ts" &&
    grep -q "^export const CLOSE_DONT_SAVE = ${cds};" "$dest/config.ts" &&
    grep -q "^export const MODEL_OBS = ${mobs};" "$dest/config.ts" &&
    grep -qF "export const FOCUS: string[] = ${lit};" "$dest/config.ts" &&
    grep -q "^export const SAVE_ON = ${save};" "$dest/config.ts" &&
    grep -qF "export const RUN_COPIES: string[] = ${clit};" "$dest/config.ts" &&
    grep -qF "export const RUN_FOLDER = \"${folder}\";" "$dest/config.ts" &&
    grep -qF "export const RUN_PREFIX = \"${prefix}\";" "$dest/config.ts" &&
    grep -qF "export const TUNING: { [k: string]: number } = ${tuning};" "$dest/config.ts" &&
    grep -q 'from "./observe-dom.js"' "$dest/modelObs.ts"
}
