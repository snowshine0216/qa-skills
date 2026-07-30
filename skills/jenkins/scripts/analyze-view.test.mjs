import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { BASH_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const REPO_ROOT = process.cwd()
const SCRIPT_PATH = join(REPO_ROOT, 'skills/jenkins/scripts/analyze-view.sh')
const FIXED_TIMESTAMP = '2026-03-30-123456'

function writeExecutable(filePath, content) {
  writeFileSync(filePath, content, { mode: 0o755 })
}

function setupStubs(successAt) {
  const sandbox = mkdtempSync(join(tmpdir(), 'analyze-view-test-'))
  const binDir = join(sandbox, 'bin')
  const callsDir = join(sandbox, 'calls')
  mkdirSync(binDir)
  mkdirSync(callsDir)

  const attemptsFile = join(callsDir, 'analyze-attempts.txt')
  const reportCalledFile = join(callsDir, 'report-called.txt')
  const sleepCallsFile = join(callsDir, 'sleep-calls.txt')

  writeExecutable(join(binDir, 'node'), `#!/usr/bin/env bash
set -Eeuo pipefail
if [[ "$*" == *"jenkins.mjs"* ]]; then
  echo '{"jobs":[{"name":"Library_ColorPalette","color":"red"}]}'
  exit 0
fi
if [[ "$*" == *"analyze-job.mjs"* ]]; then
  count=0
  [[ -f "${attemptsFile}" ]] && count="$(cat "${attemptsFile}")"
  count=$((count + 1))
  echo "$count" > "${attemptsFile}"
  [[ "$count" -ge ${successAt} ]] && exit 0
  exit 1
fi
if [[ "$*" == *"generate-manifest.mjs"* ]]; then
  echo '{"requests":[]}'
  exit 0
fi
if [[ "$*" == *"generate-report.mjs"* ]]; then
  echo called > "${reportCalledFile}"
  exit 0
fi
echo "unexpected node invocation: $*" >&2
exit 99
`)

  writeExecutable(join(binDir, 'jq'), `#!/usr/bin/env bash
set -Eeuo pipefail
if [[ "$1" == "-r" ]]; then
  cat >/dev/null
  echo "Library_ColorPalette"
  exit 0
fi
echo "0"
`)

  writeExecutable(join(binDir, 'date'), `#!/usr/bin/env bash
echo "${FIXED_TIMESTAMP}"
`)

  writeExecutable(join(binDir, 'sleep'), `#!/usr/bin/env bash
set -Eeuo pipefail
count=0
[[ -f "${sleepCallsFile}" ]] && count="$(cat "${sleepCallsFile}")"
count=$((count + 1))
echo "$count" > "${sleepCallsFile}"
exit 0
`)

  return { sandbox, binDir, attemptsFile, reportCalledFile, sleepCallsFile }
}

function runAnalyzeView(binDir) {
  return spawnSync('bash', [SCRIPT_PATH, '--ci', 'android_ci', '--view', 'SNOW_JOBS'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH}`,
      HOME: join(tmpdir(), 'no-nvm-home'),
    },
  })
}

describe('analyze-view.sh retry behavior', () => {
  it('retries analyze-job until the third attempt succeeds', () => {
    const { sandbox, binDir, attemptsFile, reportCalledFile, sleepCallsFile } = setupStubs(3)
    const runDir = join(REPO_ROOT, 'output/jenkins/SNOW_JOBS', FIXED_TIMESTAMP)
    try {
      const result = runAnalyzeView(binDir)

      expect(result.status).toBe(0)
      expect(readFileSync(attemptsFile, 'utf8').trim()).toBe('3')
      expect(readFileSync(sleepCallsFile, 'utf8').trim()).toBe('2')
      expect(readFileSync(reportCalledFile, 'utf8').trim()).toBe('called')
      expect(result.stdout).toContain('Warning: attempt 1 failed')
      expect(result.stdout).toContain('Warning: attempt 2 failed')
      expect(result.stdout).not.toContain('all attempts failed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(sandbox, { recursive: true, force: true })
    }
  }, 65000)

  it('stops after three failed attempts and logs skip warning', () => {
    const { sandbox, binDir, attemptsFile, reportCalledFile, sleepCallsFile } = setupStubs(99)
    const runDir = join(REPO_ROOT, 'output/jenkins/SNOW_JOBS', FIXED_TIMESTAMP)
    try {
      const result = runAnalyzeView(binDir)

      expect(result.status).toBe(0)
      expect(readFileSync(attemptsFile, 'utf8').trim()).toBe('3')
      expect(readFileSync(sleepCallsFile, 'utf8').trim()).toBe('3')
      expect(readFileSync(reportCalledFile, 'utf8').trim()).toBe('called')
      expect(result.stdout).toContain('Warning: all attempts failed for Library_ColorPalette, skipping.')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(sandbox, { recursive: true, force: true })
    }
  }, 65000)
})
