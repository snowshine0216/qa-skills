#!/usr/bin/env bash
# skills/automation-review/scripts/hand-login.sh (Checkpoint D 4): the hand agent logs in through
# this script so the password never appears in its transcript. It reads the password from a
# hand/secrets/<slug>.json file (mode 0600), checks that <ref> is an input of type password (security
# fix, Checkpoint F: a mistyped ref put the password into a visible field that a later snapshot printed),
# then runs `playwright-cli --raw fill <ref> <password>` and `--raw press Enter` itself.
# A fake playwright-cli on PATH records its arguments and echoes them back (as the real one prints
# the code it ran); the script must pass the password as an argument and print it nowhere.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
SCRIPT="${ROOT}/skills/automation-review/scripts/hand-login.sh"
PASS=0
FAIL=0
ok() { printf 'ok   %s\n' "$1"; PASS=$((PASS + 1)); }
nok() { printf 'FAIL %s\n' "$1"; FAIL=$((FAIL + 1)); }
check() { if eval "$2"; then ok "$1"; else nok "$1"; fi; }

T="$(mktemp -d)"
trap 'rm -rf "${T}"' EXIT
PW='Pw-Secret-991 x'
mkdir -p "${T}/bin" "${T}/run/hand/secrets" "${T}/other"
# The fake answers the password-field check (`eval <check> <ref>`) like the real one: `true` for the ref in
# FAKE_PW_REF (default e12), `false` for any other element, an error text with exit 0 (as playwright-cli
# does) for e9. It echoes every other call raw and JS-escaped (the real one prints the code it ran, the
# value in single quotes); FAKE_FILL_ERROR makes the fill print an error text, exit 0.
cat > "${T}/bin/playwright-cli" <<'FAKE'
#!/usr/bin/env bash
printf '%s\n' "$@" >> "${FAKE_ARGS}"
printf '%s\n' "$*" >> "${FAKE_CALLS}"
last="${!#}"
case " $* " in
  *" eval "*)
    if [ "${last}" = "${FAKE_PW_REF:-e12}" ]; then echo true
    elif [ "${last}" = e9 ]; then printf '### Error\nError: Ref e9 not found in the current page snapshot.\n'
    else echo false; fi
    exit 0 ;;
  *" fill "*)
    if [ -n "${FAKE_FILL_ERROR:-}" ]; then printf '### Error\nError: locator.fill: Timeout 5000ms exceeded.\n'; exit 0; fi ;;
esac
printf 'await page.fill(%s)\n' "$*"
printf '%s\n' "$*" | sed "s/'/\\\\'/g"
printf 'warn %s\n' "$*" >&2
FAKE
chmod +x "${T}/bin/playwright-cli"
export FAKE_ARGS="${T}/args.txt" FAKE_CALLS="${T}/calls.txt"

secret_file() { # path mode [password]
  printf '{"caseId":"c","user":"u","password":"%s"}\n' "${3:-${PW}}" > "$1"
  chmod "$2" "$1"
}
run_login() { # args...
  rm -f "${FAKE_ARGS}" "${FAKE_CALLS}"
  PATH="${T}/bin:${PATH}" bash "${SCRIPT}" "$@" > "${T}/out" 2> "${T}/err"
}

echo "1. logs in: the password reaches playwright-cli as an argument, never stdout or stderr"
secret_file "${T}/run/hand/secrets/c.json" 600
run_login "${T}/run/hand/secrets/c.json" e12 --session s1; rc=$?
check "exit 0" '[ "${rc}" -eq 0 ]'
check "three calls: the password-field check, the fill, the Enter" '[ "$(wc -l < "${FAKE_CALLS}" | tr -d " ")" = 3 ]'
check "call 1 checks e12 is an input of type password (raw, session s1), without the password" 'sed -n 1p "${FAKE_CALLS}" | grep -qE "^-s=s1 --raw eval .*password.* e12\$" && ! sed -n 1p "${FAKE_CALLS}" | grep -qF "${PW}"'
check "call 2 is -s=s1 --raw fill e12 <password> (raw: no code printed with the value)" '[ "$(sed -n 2p "${FAKE_CALLS}")" = "-s=s1 --raw fill e12 ${PW}" ]'
check "call 3 is -s=s1 --raw press Enter (submitted in the same step)" '[ "$(sed -n 3p "${FAKE_CALLS}")" = "-s=s1 --raw press Enter" ]'
check "stdout has no password" '! grep -qF "${PW}" "${T}/out"'
check "stderr has no password" '! grep -qF "${PW}" "${T}/err"'
check "stdout still carries playwright-cli output (redacted)" 'grep -qF "fill e12" "${T}/out"'

echo "2. refuses a file outside a hand/secrets/ directory"
secret_file "${T}/other/c.json" 600
run_login "${T}/other/c.json" e12; rc=$?
check "nonzero exit" '[ "${rc}" -ne 0 ]'
check "playwright-cli not run" '[ ! -e "${FAKE_ARGS}" ]'

echo "3. refuses a secrets file that is not mode 0600"
secret_file "${T}/run/hand/secrets/open.json" 644
run_login "${T}/run/hand/secrets/open.json" e12; rc=$?
check "nonzero exit" '[ "${rc}" -ne 0 ]'
check "playwright-cli not run" '[ ! -e "${FAKE_ARGS}" ]'

echo "4. refuses a symlink in hand/secrets/ pointing outside it"
ln -s "${T}/other/c.json" "${T}/run/hand/secrets/link.json"
run_login "${T}/run/hand/secrets/link.json" e12; rc=$?
check "nonzero exit" '[ "${rc}" -ne 0 ]'
check "playwright-cli not run" '[ ! -e "${FAKE_ARGS}" ]'

echo "5. refuses an element ref that looks like an option, and bad usage"
run_login "${T}/run/hand/secrets/c.json" --eval; rc=$?
check "nonzero exit for ref --eval" '[ "${rc}" -ne 0 ]'
run_login "${T}/run/hand/secrets/c.json"; rc=$?
check "nonzero exit without a ref" '[ "${rc}" -ne 0 ]'
check "playwright-cli not run" '[ ! -e "${FAKE_ARGS}" ]'
check "no password in any error output" '! grep -qF "${PW}" "${T}/out" "${T}/err"'

echo "6. refuses a ref that is not a password input: nothing typed, the message names the ref only"
run_login "${T}/run/hand/secrets/c.json" e7 --session s1; rc=$?
check "nonzero exit" '[ "${rc}" -ne 0 ]'
check "only the check ran (no fill, no Enter)" '[ "$(wc -l < "${FAKE_CALLS}" | tr -d " ")" = 1 ] && ! grep -qE "(fill|press) " "${FAKE_CALLS}"'
check "the password reached no playwright-cli argument" '! grep -qF "${PW}" "${FAKE_ARGS}"'
check "stderr names the ref and says it is not a password input" 'grep -qF "e7" "${T}/err" && grep -qi "not a password input" "${T}/err"'
check "no password in any output" '! grep -qF "${PW}" "${T}/out" "${T}/err"'

echo "7. refuses when the check fails (ref not in the snapshot: an error text, exit 0)"
run_login "${T}/run/hand/secrets/c.json" e9; rc=$?
check "nonzero exit" '[ "${rc}" -ne 0 ]'
check "no fill" '! grep -qE "fill " "${FAKE_CALLS}"'
check "stderr names the ref" 'grep -qF "e9" "${T}/err"'

echo "8. a failed fill (an error text, exit 0) is not submitted and exits nonzero"
FAKE_FILL_ERROR=1 run_login "${T}/run/hand/secrets/c.json" e12; rc=$?
check "nonzero exit" '[ "${rc}" -ne 0 ]'
check "no Enter after the failed fill" '! grep -qF "press Enter" "${FAKE_CALLS}"'
check "no password in any output" '! grep -qF "${PW}" "${T}/out" "${T}/err"'

echo "9. a password with a quote is redacted in its JS-escaped form too"
PWQ="Pw'Q-77 y"
PWQ_ESC="Pw\\'Q-77 y"
secret_file "${T}/run/hand/secrets/q.json" 600 "${PWQ}"
run_login "${T}/run/hand/secrets/q.json" e12; rc=$?
check "exit 0" '[ "${rc}" -eq 0 ]'
check "the fake prints the escaped form (test sanity)" '[ "$(printf "%s\n" "${PWQ}" | sed "s/'"'"'/\\\\'"'"'/g")" = "${PWQ_ESC}" ]'
check "no raw password in stdout" '! grep -qF "${PWQ}" "${T}/out"'
check "no JS-escaped password in stdout" '! grep -qF "${PWQ_ESC}" "${T}/out"'

printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[ "${FAIL}" -eq 0 ]
