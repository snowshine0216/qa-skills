# Sourced by run.sh and check.sh. make_run_copy <src-dir> <dest-dir> <ABLE_TO_FAIL> <CLOSE_DONT_SAVE> copies the
# spec modules (not *.check.ts) and sets the two run switches in the copy's config.ts. Switch values: true | false.
make_run_copy() {
  local src="$1" dest="$2" atf="$3" cds="$4" f
  case "$atf$cds" in truetrue | truefalse | falsetrue | falsefalse) ;; *)
    echo "make_run_copy: switches must be true or false (got '$atf' '$cds')" >&2; return 2 ;;
  esac
  mkdir -p "$dest"
  for f in "$src"/*.ts; do
    case "$(basename "$f")" in *.check.ts) continue ;; esac
    cp "$f" "$dest/"
  done
  sed -E -i.bak \
    -e "s/^(export const ABLE_TO_FAIL = )(true|false);/\\1${atf};/" \
    -e "s/^(export const CLOSE_DONT_SAVE = )(true|false);/\\1${cds};/" "$dest/config.ts"
  rm -f "$dest/config.ts.bak"
  grep -q "^export const ABLE_TO_FAIL = ${atf};" "$dest/config.ts" &&
    grep -q "^export const CLOSE_DONT_SAVE = ${cds};" "$dest/config.ts"
}
