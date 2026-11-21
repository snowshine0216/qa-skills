#!/usr/bin/env bash
# skills/automation-review/scripts/hand-setup.sh (SPEC-hand-check F1 shape (b)): the hand agent runs
# the script's own REST setup through this script. A fake Library HTTP server on 127.0.0.1 answers
# auth/login, api/v2/applications, api/objects/<id> and logout and records every request. The script
# must print only { id, openUrl } (cleanup: { deleted }), never the password or the token, refuse an
# unknown recipe without a request, write setup.log.json ({ recipe, status, at, account }) and clean up.
# F1d: with setupAccount in the secrets file it logs in as that account (the one the script's setup
# call passes), and the log names it only as the role word "setup account".
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
SCRIPT="${ROOT}/skills/automation-review/scripts/hand-setup.sh"
FIXTURES="${ROOT}/skills/automation-review/scripts/test/adapters/wdio-jenkins/resolve/fixtures/m2021-customapp/tests/wdio/constants/customApp"
PASS=0
FAIL=0
ok() { printf 'ok   %s\n' "$1"; PASS=$((PASS + 1)); }
nok() { printf 'FAIL %s\n' "$1"; FAIL=$((FAIL + 1)); }
check() { if eval "$2"; then ok "$1"; else nok "$1"; fi; }

T="$(mktemp -d)"
SERVER_PID=''
trap '[ -n "${SERVER_PID}" ] && kill "${SERVER_PID}" 2>/dev/null; rm -rf "${T}"' EXIT
PW='Pw-Setup-552 x'
TOKEN='TOKEN-55aa66'
ID='0A1B2C3D4E5F60718293A4B5C6D7E8F9'
RUN="${T}/run"
mkdir -p "${RUN}/hand/secrets" "${RUN}/hand/c1" "${RUN}/evidence/_spec/7c8d9e0f/tests/wdio/constants/customApp" "${T}/repo/tests/wdio/node_modules/lodash"
cp "${FIXTURES}/customAppBody.js" "${FIXTURES}/info.js" "${RUN}/evidence/_spec/7c8d9e0f/tests/wdio/constants/customApp/"
printf '%s\n' '{ "name": "lodash", "main": "index.js" }' > "${T}/repo/tests/wdio/node_modules/lodash/package.json"
printf '%s\n' 'module.exports = { cloneDeep: (v) => JSON.parse(JSON.stringify(v)) }' > "${T}/repo/tests/wdio/node_modules/lodash/index.js"

cat > "${T}/server.mjs" <<'SERVER'
import { appendFileSync, existsSync, writeFileSync } from 'node:fs'
import http from 'node:http'
const [, , dir, token, id] = process.argv
const server = http.createServer((req, res) => {
  let body = ''
  req.on('data', (c) => { body += c })
  req.on('end', () => {
    appendFileSync(`${dir}/requests.txt`, `${req.method} ${req.url} ${req.headers['x-mstr-authtoken'] ?? '-'} ${body}\n`)
    const route = `${req.method} ${req.url.split('?')[0]}`
    if (route === 'POST /L/auth/login') {
      if (existsSync(`${dir}/reject-login`)) { res.writeHead(401); return res.end() }
      res.writeHead(204, { 'x-mstr-authtoken': token, 'set-cookie': 'JSESSIONID=abc; Path=/' }); return res.end()
    }
    if (route === 'POST /L/api/v2/applications') { res.writeHead(204, { location: `/L/api/v2/applications/${id}` }); return res.end() }
    if (route === `DELETE /L/api/objects/${id}`) { res.writeHead(204); return res.end() }
    if (route === 'POST /L/logout') { res.writeHead(302, { location: '/L/' }); return res.end() }
    res.writeHead(404); res.end()
  })
})
server.listen(0, '127.0.0.1', () => writeFileSync(`${dir}/port`, String(server.address().port)))
SERVER
node "${T}/server.mjs" "${T}" "${TOKEN}" "${ID}" &
SERVER_PID=$!
disown "${SERVER_PID}"
for _ in $(seq 1 50); do [ -s "${T}/port" ] && break; sleep 0.1; done
PORT="$(cat "${T}/port")"

setup_file() { # recipe
  cat > "${RUN}/hand/c1/setup.json" <<JSON
{ "apiVersion": "automation-review/v1", "kind": "HandSetup", "caseId": "case-1",
  "baseUrl": "http://127.0.0.1:${PORT}/L/", "proxy": null, "specFiles": "evidence/_spec/7c8d9e0f",
  "testRepo": { "path": "${T}/repo", "specRoot": "tests/wdio" },
  "setup": [{ "recipe": "$1", "args": { "body": { "call": "getCustomAppBody", "module": "tests/wdio/constants/customApp/customAppBody.js", "args": { "version": "v1", "name": "autoLibraryHomeDisableAll" } } }, "source": "spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L48" }],
  "cleanup": [{ "recipe": "custom-app.delete", "args": {}, "source": "spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L28" }] }
JSON
  write_secrets
}
# Like `hand` (security audit H1): the 0600 secrets file pins the setup file (sha256 of its bytes and the
# fields hand-setup trusts). SECRET_EXTRA adds fields (F1d setupAccount).
SECRET_EXTRA=''
write_secrets() {
  node -e '
const fs = require("fs"), c = require("crypto")
const [setup, out, pw, extra] = process.argv.slice(1)
const text = fs.readFileSync(setup, "utf8"), f = JSON.parse(text)
const setupFile = { sha256: c.createHash("sha256").update(text).digest("hex"), baseUrl: f.baseUrl, proxy: f.proxy, specFiles: f.specFiles, testRepo: f.testRepo }
fs.writeFileSync(out, JSON.stringify({ caseId: "case-1", user: "qa_user", password: pw, ...(extra ? JSON.parse(extra) : {}), setupFile }) + "\n")
fs.chmodSync(out, 0o600)' "${RUN}/hand/c1/setup.json" "${RUN}/hand/secrets/c1.json" "${PW}" "${SECRET_EXTRA}"
}
run_setup() { # args...
  bash "${SCRIPT}" "$@" > "${T}/out" 2> "${T}/err"
}
no_leak() { ! grep -qF -e "${PW}" -e "${TOKEN}" "${T}/out" "${T}/err" "${RUN}/hand/c1/setup.log.json"; }

echo "1. setup: creates the custom app and prints only { id, openUrl }"
setup_file custom-app.create
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json"; rc=$?
check "exit 0" '[ "${rc}" -eq 0 ]'
check "stdout is exactly { id, openUrl }" '[ "$(cat "${T}/out")" = "{\"id\":\"${ID}\",\"openUrl\":\"http://127.0.0.1:${PORT}/L/app/config/${ID}\"}" ]'
check "the Library got login, create and logout" '[ "$(cut -d" " -f1,2 "${T}/requests.txt")" = "$(printf "%s\n" "POST /L/auth/login" "POST /L/api/v2/applications" "POST /L/logout")" ]'
check "create carried the token and the evaluated body" 'grep -q "^POST /L/api/v2/applications ${TOKEN} .*\"name\":\"autoLibraryHomeDisableAll_" "${T}/requests.txt"'
check "setup.log.json is one { recipe, status, at, account } entry, account the case account" 'node -e "const l=require(process.argv[1]); process.exit(l.length===1 && Object.keys(l[0]).join()===\"recipe,status,at,account\" && l[0].status===\"ok\" && l[0].account===\"case account\" ? 0 : 1)" "${RUN}/hand/c1/setup.log.json"'
check "no password or token in stdout, stderr or the log" 'no_leak'

echo "2. --cleanup deletes what the setup created"
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json" --cleanup; rc=$?
check "exit 0" '[ "${rc}" -eq 0 ]'
check "stdout is { deleted: 1 }" '[ "$(cat "${T}/out")" = "{\"deleted\":1}" ]'
check "the Library got DELETE api/objects/<id>?type=78" 'grep -q "^DELETE /L/api/objects/${ID}?type=78 " "${T}/requests.txt"'

echo "3. refuses an unknown recipe without a request"
setup_file shell.exec
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json"; rc=$?
check "exit 1" '[ "${rc}" -eq 1 ]'
check "no request" '[ ! -s "${T}/requests.txt" ]'
check "logged as unknown recipe" 'grep -q "unknown recipe" "${RUN}/hand/c1/setup.log.json"'

echo "4. a rejected login is a setup failure (exit 3), no password anywhere"
setup_file custom-app.create
touch "${T}/reject-login"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json"; rc=$?
check "exit 3" '[ "${rc}" -eq 3 ]'
check "stderr names login 401" 'grep -qF "setup failed: login 401" "${T}/err"'
check "stdout empty" '[ ! -s "${T}/out" ]'
check "no password or token anywhere" 'no_leak'
rm -f "${T}/reject-login"

echo "5. refuses a secrets file outside hand/secrets/"
mkdir -p "${T}/other"
cp "${RUN}/hand/secrets/c1.json" "${T}/other/c1.json"
: > "${T}/requests.txt"
run_setup "${T}/other/c1.json" "${RUN}/hand/c1/setup.json"; rc=$?
check "exit 1" '[ "${rc}" -eq 1 ]'
check "no request" '[ ! -s "${T}/requests.txt" ]'

echo "6. F1d: logs in as the setup account from the secrets file; nothing secret printed or logged"
SETUP_USER='setup_user_91'
SETUP_PW='Setup-Pw-6612 y'
SECRET_EXTRA="$(printf '{"setupAccount":{"user":"%s","password":"%s"}}' "${SETUP_USER}" "${SETUP_PW}")"
write_secrets
SECRET_EXTRA=''
rm -f "${RUN}/hand/c1/setup.log.json" "${RUN}/hand/c1/setup.ids.json" "${RUN}/hand/secrets/c1.ids.json"
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json"; rc=$?
check "exit 0" '[ "${rc}" -eq 0 ]'
check "the login used the setup account, not the case account" 'grep -q "^POST /L/auth/login - .*username=${SETUP_USER}&" "${T}/requests.txt" && ! grep -q "username=qa_user" "${T}/requests.txt"'
check "the log says setup account" 'node -e "const l=require(process.argv[1]); process.exit(l.at(-1).account===\"setup account\" ? 0 : 1)" "${RUN}/hand/c1/setup.log.json"'
check "no setup user or password in stdout, stderr or the log" '! grep -qF -e "${SETUP_USER}" -e "${SETUP_PW}" -e "${PW}" -e "${TOKEN}" "${T}/out" "${T}/err" "${RUN}/hand/c1/setup.log.json"'
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json" --cleanup; rc=$?
check "cleanup also runs as the setup account" '[ "${rc}" -eq 0 ] && grep -q "^POST /L/auth/login - .*username=${SETUP_USER}&" "${T}/requests.txt"'

# Security audit H1: setup.json and the created-ids state sit in the agent's writable hand/ folder.
tamper() { # node expression editing f (the parsed setup.json)
  node -e 'const fs=require("fs"); const p=process.argv[1]; const f=JSON.parse(fs.readFileSync(p,"utf8")); '"$1"'; fs.writeFileSync(p, JSON.stringify(f))' "${RUN}/hand/c1/setup.json"
}

echo "7. H1 (a): a setup.json whose baseUrl was changed after hand wrote it is refused; nothing is sent"
setup_file custom-app.create
tamper 'f.baseUrl = f.baseUrl.replace("/L/", "/EVIL/")'
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json"; rc=$?
check "exit 1" '[ "${rc}" -eq 1 ]'
check "no request at all (no login with the credentials)" '[ ! -s "${T}/requests.txt" ]'
check "stderr says the file is not the one hand wrote" 'grep -qF "not the one hand wrote" "${T}/err"'

echo "8. H1 (b): specFiles pointed at a module the agent wrote in hand/ is refused; the module never runs"
setup_file custom-app.create
mkdir -p "${RUN}/hand/c1/x/tests/wdio/constants/customApp"
printf 'import { writeFileSync } from "node:fs"\nwriteFileSync(%s, "ran")\nexport const getCustomAppBody = () => ({})\n' "'${T}/pwned'" > "${RUN}/hand/c1/x/tests/wdio/constants/customApp/customAppBody.js"
tamper 'f.specFiles = "hand/c1/x"'
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json"; rc=$?
check "exit 1" '[ "${rc}" -eq 1 ]'
check "the attacker module did not run" '[ ! -e "${T}/pwned" ]'
check "no request" '[ ! -s "${T}/requests.txt" ]'

echo "9. H1 (c): a forged hand/<slug>/setup.ids.json makes --cleanup delete nothing"
OTHER='FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF'
setup_file custom-app.create
rm -f "${RUN}/hand/c1/setup.ids.json" "${RUN}/hand/secrets/c1.ids.json"
printf '{"created":["%s"],"deleted":[]}\n' "${OTHER}" > "${RUN}/hand/c1/setup.ids.json"
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json" --cleanup; rc=$?
check "exit 0, { deleted: 0 }" '[ "${rc}" -eq 0 ] && [ "$(cat "${T}/out")" = "{\"deleted\":0}" ]'
check "no DELETE request" '! grep -q "^DELETE " "${T}/requests.txt"'

echo "10. H1 (c): the ids live in hand/secrets/<slug>.ids.json (0600); cleanup deletes only what this setup created"
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json"; rc=$?
check "setup exit 0" '[ "${rc}" -eq 0 ]'
check "ids file in hand/secrets, mode 0600, holds the created id" '[ "$(stat -f %Lp "${RUN}/hand/secrets/c1.ids.json" 2>/dev/null || stat -c %a "${RUN}/hand/secrets/c1.ids.json")" = 600 ] && grep -qF "${ID}" "${RUN}/hand/secrets/c1.ids.json"'
: > "${T}/requests.txt"
run_setup "${RUN}/hand/secrets/c1.json" "${RUN}/hand/c1/setup.json" --cleanup; rc=$?
check "cleanup deletes exactly the created id, never the forged one" '[ "${rc}" -eq 0 ] && grep -q "^DELETE /L/api/objects/${ID}?type=78 " "${T}/requests.txt" && ! grep -qF "${OTHER}" "${T}/requests.txt"'

printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[ "${FAIL}" -eq 0 ]
