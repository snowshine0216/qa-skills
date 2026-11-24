// The offline guard (test-setup/harness-scorecard-offline.mjs): every harness-scorecard test runs with a
// refusing `gh` first on PATH and a Jira REST lib whose functions fail, so a test that forgets its fake
// cannot reach GitHub or Jira. A test that puts its own fake first still wins (it sets its env after).
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { createGhRunner } from '../lib/readers/github/ghRunner.mjs'

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('offline guard for the harness-scorecard tests', () => {
  it('the default gh runner reaches the refusing stub, not GitHub', async () => {
    await expect(createGhRunner()(['search', 'prs', 'x'])).rejects.toThrow('REAL_GH_BLOCKED_IN_TESTS')
  })

  it('jira-read.sh with the default env sources the blocked REST lib and fails before any request', () => {
    const result = spawnSync('bash', [join(SCRIPTS, 'jira-read.sh'), 'fields'], { encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env: process.env })
    expect(result.status).toBe(7)
    expect(result.stderr).toContain('JIRA_READ_ERROR=RUNTIME')
    expect(result.stdout).toContain('REAL_JIRA_BLOCKED_IN_TESTS')
  }, 2 * BASH_TIMEOUT_MS)

  const HELPERS = ['jira_require_runtime', 'jira_api_base', 'jira_curl_json GET x', 'jira_curl_credentials', 'jira_user_email', 'jira_config_login']
  it.each(HELPERS)('the blocked REST lib refuses %s, on stderr', (call) => {
    const result = spawnSync('bash', ['-c', `source "$HARNESS_JIRA_REST_LIB" && ${call}`], { encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env: process.env })
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('REAL_JIRA_BLOCKED_IN_TESTS')
  }, 2 * BASH_TIMEOUT_MS)
})
