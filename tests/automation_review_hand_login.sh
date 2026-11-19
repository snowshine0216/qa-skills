#!/usr/bin/env bash
# skills/automation-review/scripts/hand-login.sh (Checkpoint D 4): the hand agent logs in through
# this script so the password never appears in its transcript. It reads the password from a
# hand/secrets/<slug>.json file (mode 0600) and runs `playwright-cli fill <ref> <password>` itself.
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
cat > "${T}/bin/playwright-cli" <<'FAKE'
#!/usr/bin/env bash
printf '%s\n' "$@" >> "${FAKE_ARGS}"
printf 'await page.fill(%s)\n' "$*"
printf 'warn %s\n' "$*" >&2
FAKE
chmod +x "${T}/bin/playwright-cli"
export FAKE_ARGS="${T}/args.txt"

secret_file() { # path mode
  printf '{"caseId":"c","user":"u","password":"%s"}\n' "${PW}" > "$1"
  chmod "$2" "$1"
}
run_login() { # args...
  rm -f "${FAKE_ARGS}"
  PATH="${T}/bin:${PATH}" bash "${SCRIPT}" "$@" > "${T}/out" 2> "${T}/err"
}

echo "1. logs in: the password reaches playwright-cli as an argument, never stdout or stderr"
secret_file "${T}/run/hand/secrets/c.json" 600
run_login "${T}/run/hand/secrets/c.json" e12 --session s1; rc=$?
check "exit 0" '[ "${rc}" -eq 0 ]'
check "fake got -s=s1 fill e12 <password>, then -s=s1 press Enter (submitted in the same step)" '[ "$(cat "${FAKE_ARGS}" 2>/dev/null)" = "$(printf "%s\n" -s=s1 fill e12 "${PW}" -s=s1 press Enter)" ]'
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

printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[ "${FAIL}" -eq 0 ]
