import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { BASH_TIMEOUT_MS } from '../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(__dirname, 'qa-skills-update-check')
const LOCAL_VERSION = readFileSync(resolve(__dirname, '..', 'VERSION'), 'utf8').trim()

// Fake curl binary — reads QA_SKILLS_FAKE_CURL_RESPONSE from env.
// Empty or "FAIL" → exit 1 (simulates network failure).
// Otherwise → echo the value (simulates successful fetch).
const FAKE_CURL_SCRIPT = `#!/usr/bin/env bash
RESP="\${QA_SKILLS_FAKE_CURL_RESPONSE:-}"
if [ -z "$RESP" ] || [ "$RESP" = "FAIL" ]; then
  exit 1
fi
printf '%s' "$RESP"
`

let fakeBinDir
const perTestHomeDirs = []

// Fake gh binary — always exits 1 (simulates gh unavailable / not authenticated).
// This ensures tests that don't set QA_SKILLS_REMOTE_VERSION_URL don't leak
// through to the real gh API and pick up the actual remote VERSION.
const FAKE_GH_SCRIPT = `#!/usr/bin/env bash
exit 1
`

beforeAll(() => {
  fakeBinDir = mkdtempSync(join(tmpdir(), 'qa-skills-fake-bin-'))
  writeFileSync(join(fakeBinDir, 'curl'), FAKE_CURL_SCRIPT, { mode: 0o755 })
  writeFileSync(join(fakeBinDir, 'gh'), FAKE_GH_SCRIPT, { mode: 0o755 })
})

afterAll(() => {
  rmSync(fakeBinDir, { recursive: true, force: true })
  for (const dir of perTestHomeDirs) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function runUpdateCheck(env = {}) {
  // Each invocation gets its own QA_SKILLS_HOME so the 1-hour throttle cache
  // from a prior run in the same test suite never causes a false-silent exit.
  const freshHome = mkdtempSync(join(tmpdir(), 'qa-skills-home-'))
  perTestHomeDirs.push(freshHome)
  return spawnSync('bash', [SCRIPT], {
    timeout: BASH_TIMEOUT_MS,
    env: {
      ...process.env,
      PATH: `${fakeBinDir}:${process.env.PATH}`,
      QA_SKILLS_REMOTE_VERSION_URL: 'http://example.test/VERSION',
      QA_SKILLS_HOME: freshHome,
      ...env,
    },
    encoding: 'utf8',
  })
}

describe('bin/qa-skills-update-check', () => {
  it('TC-01: prints UPGRADE_AVAILABLE <old> <new> and exits 1 when remote is newer', () => {
    const result = runUpdateCheck({ QA_SKILLS_FAKE_CURL_RESPONSE: '99.0.0' })
    expect(result.stdout.trim()).toBe(`UPGRADE_AVAILABLE ${LOCAL_VERSION} 99.0.0`)
    expect(result.status).toBe(1)
  }, 65000)

  it('TC-02: silent exit 0 when versions match', () => {
    const result = runUpdateCheck({ QA_SKILLS_FAKE_CURL_RESPONSE: LOCAL_VERSION })
    expect(result.stdout.trim()).toBe('')
    expect(result.status).toBe(0)
  }, 65000)

  it('TC-03: silent exit 0 on network failure (curl exits non-zero)', () => {
    const result = runUpdateCheck({ QA_SKILLS_FAKE_CURL_RESPONSE: 'FAIL' })
    expect(result.stdout.trim()).toBe('')
    expect(result.status).toBe(0)
  }, 65000)

  it('TC-04: strips v-prefix from remote version in output', () => {
    const result = runUpdateCheck({ QA_SKILLS_FAKE_CURL_RESPONSE: 'v99.0.0' })
    expect(result.stdout.trim()).toBe(`UPGRADE_AVAILABLE ${LOCAL_VERSION} 99.0.0`)
    expect(result.status).toBe(1)
  }, 65000)

  it('TC-05: whitespace-only remote response treated as network failure', () => {
    const result = runUpdateCheck({ QA_SKILLS_FAKE_CURL_RESPONSE: '   ' })
    expect(result.stdout.trim()).toBe('')
    expect(result.status).toBe(0)
  }, 65000)

  it('TC-06: unconfigured remote URL (empty) exits 0 silently', () => {
    const result = runUpdateCheck({ QA_SKILLS_REMOTE_VERSION_URL: '' })
    expect(result.stdout.trim()).toBe('')
    expect(result.status).toBe(0)
  }, 65000)
})
