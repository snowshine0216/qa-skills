import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, it, expect } from 'vitest'
import { execSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT = new URL('../regenerate-report.mjs', import.meta.url).pathname

function run(args = '', opts = {}) {
  return execSync(`node ${SCRIPT} ${args}`, { stdio: 'pipe', timeout: NODE_TIMEOUT_MS, ...opts })
}

describe('regenerate-report', () => {
  it('regenerates report.md from metadata.json + final-failures.json', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'regen-test-'))
    const metadata = { jobUrl: 'http://ci/job/MyJob/42/', date: '2026-04-01', baseUrl: 'http://app' }
    const failures = [{ tcId: 'TC001', specFile: 'foo.spec.js', verdict: { verdict: 'fix_script' } }]
    writeFileSync(join(runDir, 'metadata.json'), JSON.stringify(metadata))
    writeFileSync(join(runDir, 'final-failures.json'), JSON.stringify(failures))
    run(runDir)
    const report = readFileSync(join(runDir, 'report.md'), 'utf8')
    expect(report).toContain('# Job Failure Report')
    expect(report).toContain('TC001')
    expect(report).toContain('http://ci/job/MyJob/42/')
  })

  it('exits with error and prints usage when no run-dir argument', () => {
    let stderr = ''
    try { run('') } catch (e) { stderr = e.stderr?.toString() ?? '' }
    expect(stderr).toContain('Usage')
  })

  it('exits with error when metadata.json is missing', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'regen-test-'))
    expect(() => run(runDir)).toThrow()
  })

  it('exits with error when metadata.json is missing required fields', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'regen-test-'))
    writeFileSync(join(runDir, 'metadata.json'), JSON.stringify({ date: '2026-04-01' })) // missing jobUrl
    writeFileSync(join(runDir, 'final-failures.json'), '[]')
    let stderr = ''
    try { run(runDir) } catch (e) { stderr = e.stderr?.toString() ?? '' }
    expect(stderr).toContain('jobUrl')
  })
})
