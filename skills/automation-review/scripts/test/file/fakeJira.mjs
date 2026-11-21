// A fake `jira` (jira-cli) and a fake `curl` for the run.sh file tests: written into a temp bin that goes
// first on PATH, so the real jira-cli wrappers (jira-run.sh, search-jira.sh, attach-jira.sh) run unchanged
// and Jira is never reached. Every call is recorded under <dir>/calls (argv one per line, plus the body
// file of create / comment). Behaviour per env: FAKE_JIRA_SEARCH hit | miss | fail, FAKE_JIRA_CREATE ok | fail | required (a multi-line "Error:"),
// FAKE_JIRA_COMMENT ok | fail, FAKE_CURL ok | fail. Any other jira verb exits 99 (edit, move, assign…).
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
  "issue create")
    body "$@"
    [ "\${FAKE_JIRA_CREATE:-ok}" = required ] && { printf 'Error:\\ncustomfield_10040: Regression is required.\\n' >&2; exit 1; }
    [ "\${FAKE_JIRA_CREATE:-ok}" = ok ] || { echo 'Error: field priority is invalid' >&2; exit 1; }
    printf '{"id":"10001","key":"BCIN-777","self":"https://example.atlassian.net/rest/api/2/issue/10001"}\\n' ;;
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
cat > "\${calls}/\${n}.stdin"
[ "\${FAKE_CURL:-ok}" = ok ] || { echo 'curl: (22) The requested URL returned error: 500' >&2; exit 22; }
echo '[{"id":"1"}]'
`

export const FAKE_TOKEN = 'tok-FAKE-SENTINEL-9'

/** Writes the fakes under `dir`; returns the env the jira io needs (PATH first, fake credentials). */
export const fakeJira = (dir, behaviour = {}) => {
  mkdirSync(join(dir, 'bin'), { recursive: true })
  writeFileSync(join(dir, 'bin', 'jira'), JIRA)
  writeFileSync(join(dir, 'bin', 'curl'), CURL)
  chmodSync(join(dir, 'bin', 'jira'), 0o755)
  chmodSync(join(dir, 'bin', 'curl'), 0o755)
  return {
    PATH: `${join(dir, 'bin')}:${process.env.PATH}`, HOME: dir, FAKE_DIR: dir,
    JIRA_API_TOKEN: FAKE_TOKEN, JIRA_BASE_URL: 'https://example.atlassian.net', JIRA_USER_EMAIL: 'bot@example.com',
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
