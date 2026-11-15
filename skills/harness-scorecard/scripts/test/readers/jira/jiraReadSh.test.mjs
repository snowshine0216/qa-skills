// jira-read.sh: GET-only allowlist over jira-rest.sh. A fake jira-rest.sh records every request;
// nothing reaches the network.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'jira-read.sh')
const BASE = 'https://jira.test/rest/api/3'

const FAKE_REST = `
jira_require_runtime() { :; }
jira_api_base() { printf '%s' '${BASE}'; }
jira_curl_json() {
  printf '%s %s\\n' "$1" "$2" >> "$FAKE_REST_LOG"
  if [[ -n "\${FAKE_REST_FAIL:-}" ]]; then
    [[ "$FAKE_REST_FAIL" == network ]] && { echo 'curl: (6) Could not resolve host' >&2; return 6; }
    echo "curl: (56) The requested URL returned error: $FAKE_REST_FAIL" >&2; return 22
  fi
  printf '{"ok":true}'
}
`

let dir
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'harness-jira-sh-'))
  writeFileSync(join(dir, 'jira-rest.sh'), FAKE_REST)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const runScript = (args, fail = '') => {
  const result = spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
    env: { ...process.env, HARNESS_JIRA_REST_LIB: join(dir, 'jira-rest.sh'), FAKE_REST_LOG: join(dir, 'requests.log'), FAKE_REST_FAIL: fail },
  })
  const log = join(dir, 'requests.log')
  return { ...result, requests: existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [] }
}

const JQL = 'labels in (ai-filed) AND created >= "2026-10-01"'
// RFC 3986 strict (jq @uri also escapes ( ) ! ' *).
const ENC = encodeURIComponent(JQL).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

describe('jira-read.sh allowlist (GET only)', () => {
  it.each([
    [['fields'], `GET ${BASE}/field`],
    [['search', JQL, 'status,labels', '100'], `GET ${BASE}/search/jql?jql=${ENC}&fields=status,labels&maxResults=100`],
    [['search', JQL, 'status', '100', 'TOKEN-2'], `GET ${BASE}/search/jql?jql=${ENC}&fields=status&maxResults=100&nextPageToken=TOKEN-2`],
    [['issue', 'BCIN-10478', 'status', '--changelog'], `GET ${BASE}/issue/BCIN-10478?fields=status&expand=changelog`],
    [['issue', 'BCIN-10478', 'labels,created,status'], `GET ${BASE}/issue/BCIN-10478?fields=labels,created,status`],
    [['changelog', 'BCIN-10478', '100'], `GET ${BASE}/issue/BCIN-10478/changelog?startAt=100&maxResults=100`],
  ])('%j → one GET', (args, request) => {
    const result = runScript(args)
    expect(result.status).toBe(0)
    expect(result.stdout).toBe('{"ok":true}')
    expect(result.requests).toEqual([request])
  }, 3 * BASH_TIMEOUT_MS)

  it.each([
    [[]],
    [['POST', 'issue']],
    [['transition', 'BCIN-1', '31']],
    [['comment', 'BCIN-1', 'hi']],
    [['issue', '../BCIN-1', 'status']],
    [['issue', 'BCIN-1', 'status&expand=x']],
    [['issue', 'BCIN-1', 'status', '--watch']],
    [['search', JQL, 'status', '101']],
    [['search', JQL, 'status', '100', 'tok&x=1']],
    [['changelog', 'BCIN-1', '-1']],
    [['fields', 'extra']],
  ])('rejects %j with exit 2 and makes no request', (args) => {
    const result = runScript(args)
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('ENDPOINT_NOT_ALLOWED')
    expect(result.requests).toEqual([])
  }, 3 * BASH_TIMEOUT_MS)

  it.each([
    ['401', 3, 'AUTH'], ['403', 3, 'AUTH'], ['404', 4, 'NOT_FOUND'], ['500', 5, 'HTTP'], ['network', 6, 'NETWORK'],
  ])('HTTP failure %s → exit %d (%s), code only on stderr', (fail, status, code) => {
    const result = runScript(['issue', 'BCIN-1', 'status'], fail)
    expect(result.status).toBe(status)
    expect(result.stderr.trim()).toMatch(new RegExp(`^JIRA_READ_ERROR=${code}`))
    expect(result.stdout).toBe('')
  }, 3 * BASH_TIMEOUT_MS)

  it('the script itself names no write method', () => {
    expect(readFileSync(SCRIPT, 'utf8')).not.toMatch(/\b(POST|PUT|DELETE|PATCH)\b/)
  })
})
