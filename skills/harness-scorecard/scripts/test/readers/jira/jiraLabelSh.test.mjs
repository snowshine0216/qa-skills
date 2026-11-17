// jira-label.sh: the scorecard's only Jira write. A fake jira-rest.sh records every request (method,
// URL, body); nothing reaches the network.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'jira-label.sh')
const BASE = 'https://jira.test/rest/api/3'
const TOKEN = 'fake-token-s3cr3t'
const BODY = '{"update":{"labels":[{"add":"ai-missed"}]}}'

// On failure the fake echoes the URL and token on stderr, so the no-leak assertions bite.
const FAKE_REST = `
jira_require_runtime() { :; }
jira_api_base() { printf '%s' '${BASE}'; }
jira_curl_json() {
  printf '%s %s %s\\n' "$1" "$2" "$(cat "\${3:-/dev/null}")" >> "$FAKE_REST_LOG"
  if [[ -n "\${FAKE_REST_FAIL:-}" ]]; then
    [[ "$FAKE_REST_FAIL" == network ]] && { echo "curl: (6) Could not resolve host $2 $JIRA_API_TOKEN" >&2; return 6; }
    echo "curl: (22) The requested URL returned error: $FAKE_REST_FAIL $2 $JIRA_API_TOKEN" >&2; return 22
  fi
}
`

let dir
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'harness-jira-label-'))
  writeFileSync(join(dir, 'jira-rest.sh'), FAKE_REST)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const runScript = (args, { fail = '', lib = join(dir, 'jira-rest.sh') } = {}) => {
  const log = join(dir, 'requests.log')
  const result = spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
    env: { ...process.env, HARNESS_JIRA_REST_LIB: lib, FAKE_REST_LOG: log, FAKE_REST_FAIL: fail, JIRA_API_TOKEN: TOKEN },
  })
  return { ...result, requests: existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [] }
}

const expectNoLeak = (result) => {
  for (const secret of [TOKEN, BASE, 'jira.test']) {
    expect(result.stdout).not.toContain(secret)
    expect(result.stderr).not.toContain(secret)
  }
}

describe('jira-label.sh (one PUT, fixed label)', () => {
  it('add-ai-missed <KEY> → exactly one PUT with the fixed body', () => {
    const result = runScript(['add-ai-missed', 'BCIN-123'])
    expect(result.status).toBe(0)
    expect(result.stdout).toBe('{"ok":true,"key":"BCIN-123","label":"ai-missed"}')
    expect(result.requests).toEqual([`PUT ${BASE}/issue/BCIN-123 ${BODY}`])
    expectNoLeak(result)
  }, 3 * BASH_TIMEOUT_MS)

  it.each([
    [[]],
    [['add-ai-missed']],
    [['add-label', 'BCIN-123']],
    [['add-label', 'BCIN-123', 'ai-missed']],
    [['add-ai-missed', 'BCIN-123', 'extra']],
    [['add-ai-missed', 'BCIN-123', 'ai-filed']],
    [['add-ai-missed', 'bcin-123']],
    [['add-ai-missed', 'BCIN-']],
    [['add-ai-missed', 'BCIN-1/../x']],
    [['add-ai-missed', 'BCIN-1?fields=x']],
    [['issue', 'BCIN-123', 'status']],
  ])('rejects %j with exit 2 and makes no request', (args) => {
    const result = runScript(args)
    expect(result.status).toBe(2)
    expect(result.stderr.trim()).toBe('JIRA_LABEL_ERROR=ENDPOINT_NOT_ALLOWED')
    expect(result.stdout).toBe('')
    expect(result.requests).toEqual([])
  }, 3 * BASH_TIMEOUT_MS)

  it.each([
    ['401', 3, 'AUTH'], ['403', 3, 'AUTH'], ['404', 4, 'NOT_FOUND'], ['500', 5, 'HTTP'], ['network', 6, 'NETWORK'],
  ])('failure %s → exit %d (%s), code only on stderr, nothing leaked', (fail, status, code) => {
    const result = runScript(['add-ai-missed', 'BCIN-123'], { fail })
    expect(result.status).toBe(status)
    expect(result.stderr.trim()).toBe(`JIRA_LABEL_ERROR=${code}`)
    expect(result.stdout).toBe('')
    expect(result.requests).toHaveLength(1)
    expectNoLeak(result)
  }, 3 * BASH_TIMEOUT_MS)

  it('missing REST runtime → exit 7 (RUNTIME), no request', () => {
    const result = runScript(['add-ai-missed', 'BCIN-123'], { lib: join(dir, 'missing.sh') })
    expect(result.status).toBe(7)
    expect(result.stderr.trim()).toBe('JIRA_LABEL_ERROR=RUNTIME')
    expect(result.requests).toEqual([])
  }, 3 * BASH_TIMEOUT_MS)

  it('the script names only PUT and only the ai-missed label', () => {
    const source = readFileSync(SCRIPT, 'utf8')
    expect(source).not.toMatch(/\b(POST|DELETE|PATCH|GET)\b/)
    expect(source.match(/"add":"[^"]*"/g)).toEqual(['"add":"ai-missed"'])
  })
})
