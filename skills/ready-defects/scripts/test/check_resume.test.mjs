import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CHECK_RESUME = join(__dirname, '..', 'check_resume.sh')

const run = (runKey, runDir) => {
  try {
    const out = execSync(`bash ${CHECK_RESUME} ${runKey} ${runDir}`, { encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    return out.trim()
  } catch (e) {
    return e.stdout?.trim() ?? ''
  }
}

describe('check_resume.sh', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'check-resume-'))
  })

  afterEach(() => rmSync(runDir, { recursive: true }))

  it('returns FRESH when run directory does not exist', () => {
    const nonExistent = join(runDir, 'does-not-exist')
    expect(run('my-key', nonExistent)).toBe('REPORT_STATE=FRESH')
  }, 65000)

  it('returns FRESH when run dir exists but is empty', () => {
    expect(run('my-key', runDir)).toBe('REPORT_STATE=FRESH')
  }, 65000)

  it('returns REPORT_EXISTS when aggregate report file is present', () => {
    writeFileSync(join(runDir, 'my-key_AGGREGATE_REPORT.md'), '# Report')
    expect(run('my-key', runDir)).toBe('REPORT_STATE=REPORT_EXISTS')
  }, 65000)

  it('returns CONTEXT_ONLY when jira_raw.json exists but no task.json', () => {
    const contextDir = join(runDir, 'context')
    mkdirSync(contextDir)
    writeFileSync(join(contextDir, 'jira_raw.json'), '{}')
    expect(run('my-key', runDir)).toBe('REPORT_STATE=CONTEXT_ONLY')
  }, 65000)

  it('returns PLANS_COMPLETE when all defects are completed', () => {
    const task = {
      total_defects: 2,
      defects: {
        'A-1': { analysis_status: 'completed' },
        'A-2': { analysis_status: 'completed' },
      },
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    expect(run('my-key', runDir)).toBe('REPORT_STATE=PLANS_COMPLETE')
  }, 65000)

  it('returns PLANS_PARTIAL when some defects are completed', () => {
    const task = {
      total_defects: 3,
      defects: {
        'A-1': { analysis_status: 'completed' },
        'A-2': { analysis_status: 'pending' },
        'A-3': { analysis_status: 'pending' },
      },
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    expect(run('my-key', runDir)).toBe('REPORT_STATE=PLANS_PARTIAL')
  }, 65000)

  it('returns FRESH when task.json has 0 total_defects', () => {
    const task = { total_defects: 0, defects: {} }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    expect(run('my-key', runDir)).toBe('REPORT_STATE=FRESH')
  }, 65000)

  it('exits with error when called without arguments', () => {
    let exitCode = 0
    try {
      execSync(`bash ${CHECK_RESUME}`, { encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    } catch (e) {
      exitCode = e.status
    }
    expect(exitCode).toBe(1)
  }, 65000)
})
