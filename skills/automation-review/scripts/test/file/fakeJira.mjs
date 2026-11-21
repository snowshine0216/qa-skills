// A fake `jira` (jira-cli) and a fake `curl` for the run.sh file tests: written into a temp bin that goes
// first on PATH, so the real jira-cli wrappers (jira-run.sh, search-jira.sh, create-jira.sh, attach-jira.sh,
// resolve-jira-user.sh) run unchanged and Jira is never reached. Every call is recorded under <dir>/calls (argv
// one per line, plus the comment template / the REST create payload as the body). Also writes a jira-cli config
// (HOME/.config/.jira/.config.yml) with the BCIN custom fields Regression (option), Release (version) and Build
// Number (string). Behaviour per env: FAKE_JIRA_SEARCH hit | miss | fail, FAKE_JIRA_CREATE ok | fail | version (Jira's
// 400 body for a Release sent as a string), FAKE_JIRA_COMMENT ok | fail, FAKE_CURL ok | fail (the attachment upload),
// FAKE_JIRA_USERS one | none (the user search). Any jira verb but issue list / comment exits 99 (create, edit, move…).
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const JIRA = `#!/bin/bash
calls="\${FAKE_DIR}/calls"; mkdir -p "\${calls}"
n=$(( $(ls "\${calls}" | grep -c '\\.argv$') + 1 ))
printf '%s\\n' "$@" > "\${calls}/\${n}.argv"
body() { local prev=""; for a in "$@"; do if [ "\${prev}" = -T ] || [ "\${prev}" = --template ]; then cat "\${a}" > "\${calls}/\${n}.body"; fi; prev="\${a}"; done; }
case "$1 $2" in
  "issue list")
    case "\${FAKE_JIRA_SEARCH:-miss}" in
      hit) printf 'BCIN-120\\nBCIN-99\\n' ;;
      miss) echo '✗ No result found for given query in project "BCIN"' >&2; exit 1 ;;
      *) echo 'Error: 401 Unauthorized' >&2; exit 1 ;;
    esac ;;
  "issue comment")
    body "$@"
    [ "\${FAKE_JIRA_COMMENT:-ok}" = ok ] || { echo 'Error: comment refused' >&2; exit 1; }
    echo '✓ Comment added to issue "BCIN-99"' ;;
  *) echo "fake jira: unexpected verb $1 $2" >&2; exit 99 ;;
esac
`

const CURL = `#!/bin/bash
calls="\${FAKE_DIR}/calls"; mkdir -p "\${calls}"
n=$(( $(ls "\${calls}" | grep -c '\\.argv$') + 1 ))
{ echo curl; printf '%s\\n' "$@"; } > "\${calls}/\${n}.argv"
for a in "$@"; do [ "\${a}" = -K ] && { cat > "\${calls}/\${n}.stdin"; break; }; done
url="\${@: -1}"
prev=""; for a in "$@"; do [ "\${prev}" = --data-binary ] && cat "\${a#@}" > "\${calls}/\${n}.body"; prev="\${a}"; done
case "\${url}" in
  */rest/api/3/issue)
    case "\${FAKE_JIRA_CREATE:-ok}" in
      ok) printf '{"id":"10001","key":"BCIN-777","self":"https://example.atlassian.net/rest/api/3/issue/10001"}' ;;
      version) printf '{"errorMessages":[],"errors":{"customfield_10422":"The Release value must be an object"}}'; echo 'curl: (22) The requested URL returned error: 400' >&2; exit 22 ;;
      *) printf '{"errorMessages":["Field priority is invalid."],"errors":{}}'; echo 'curl: (22) The requested URL returned error: 400' >&2; exit 22 ;;
    esac ;;
  */rest/api/3/user/search*)
    [ "\${FAKE_JIRA_USERS:-one}" = one ] && printf '[{"accountId":"5b10a2844c20165700ede21g","displayName":"QA Owner","emailAddress":"qa@example.com"}]' || printf '[]' ;;
  *)
    [ "\${FAKE_CURL:-ok}" = ok ] || { echo 'curl: (22) The requested URL returned error: 500' >&2; exit 22; }
    echo '[{"id":"1"}]' ;;
esac
`

const CONFIG = `installation: Cloud
issue:
    fields:
        custom:
            - name: Regression
              key: customfield_10040
              schema:
                datatype: option
            - name: Build Number
              key: customfield_10044
              schema:
                datatype: string
            - name: Release
              key: customfield_10422
              schema:
                datatype: version
login: bot@example.com
`

export const FAKE_TOKEN = 'tok-FAKE-SENTINEL-9'

/** Writes the fakes under `dir`; returns the env the jira io needs (PATH first, fake credentials). */
export const fakeJira = (dir, behaviour = {}) => {
  mkdirSync(join(dir, 'bin'), { recursive: true })
  writeFileSync(join(dir, 'bin', 'jira'), JIRA)
  writeFileSync(join(dir, 'bin', 'curl'), CURL)
  chmodSync(join(dir, 'bin', 'jira'), 0o755)
  chmodSync(join(dir, 'bin', 'curl'), 0o755)
  mkdirSync(join(dir, '.config', '.jira'), { recursive: true })
  writeFileSync(join(dir, '.config', '.jira', '.config.yml'), CONFIG)
  return {
    PATH: `${join(dir, 'bin')}:${process.env.PATH}`, HOME: dir, FAKE_DIR: dir,
    JIRA_API_TOKEN: FAKE_TOKEN, JIRA_BASE_URL: 'https://example.atlassian.net', JIRA_USER_EMAIL: 'bot@example.com',
    JIRA_USER_CACHE_FILE: join(dir, 'user-cache.json'),
    ...behaviour,
  }
}

/** The recorded calls in order: { argv: string[], body: string | null, stdin: string | null }. */
export const fakeCalls = (dir) => {
  const at = join(dir, 'calls')
  if (!existsSync(at)) return []
  const count = readdirSync(at).filter((n) => n.endsWith('.argv')).length
  const read = (n, ext) => (existsSync(join(at, `${n}.${ext}`)) ? readFileSync(join(at, `${n}.${ext}`), 'utf8') : null)
  return Array.from({ length: count }, (_, i) => i + 1)
    .map((n) => ({ argv: read(n, 'argv').trimEnd().split('\n'), body: read(n, 'body'), stdin: read(n, 'stdin') }))
}
