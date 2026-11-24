import { describe, it, expect } from 'vitest'
import { evaluateStoredTester } from '../../lib/ci/storedTester.mjs'

const SPEC = 'tests/wdio/specs/regression/reportEditor/X.spec.js'
const job = (Tester) => ({ leaf: true, parameters: Tester === undefined ? {} : { Tester } })
const reads = [{ path: SPEC, reason: 'reads run credentials' }]

describe('evaluateStoredTester', () => {
  it('reports a Tester mismatch when a spec depends on the run credentials', () => {
    const verdict = evaluateStoredTester({
      job: job('app'), automationUser: 'report.export', credentialSpecs: reads,
    })
    expect(verdict.ok).toBe(false)
    const text = verdict.issues.join(' ')
    expect(text).toContain("stored Tester 'app'")
    expect(text).toContain("'report.export'")
    expect(text).toContain(SPEC)
    expect(text).toMatch(/Jenkinsfile resets.*Tester.*every run/)
    expect(text).toMatch(/tests\/wdio\/constants\//)
    expect(text).toMatch(/pin/i)
    expect(text).toMatch(/stored Tester is report\.export/)
  })

  it('accepts a Tester mismatch when every spec is pinned', () => {
    expect(evaluateStoredTester({
      job: job('app'), automationUser: 'report.export', credentialSpecs: [],
    })).toEqual({ ok: true, issues: [] })
  })

  it('accepts a stored Tester equal to the automation user', () => {
    expect(evaluateStoredTester({
      job: job('report.export'), automationUser: 'report.export', credentialSpecs: reads,
    })).toEqual({ ok: true, issues: [] })
  })

  it('compares trimmed values', () => {
    expect(evaluateStoredTester({
      job: job(' report.export '), automationUser: 'report.export', credentialSpecs: reads,
    }).ok).toBe(true)
  })

  it('treats a missing stored Tester as a mismatch with a clear message', () => {
    const verdict = evaluateStoredTester({
      job: job(undefined), automationUser: 'report.export', credentialSpecs: reads,
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.issues.join(' ')).toMatch(/no stored Tester/)
    expect(verdict.issues.join(' ')).toMatch(/Jenkinsfile default/)
  })

  it('treats a blank stored Tester as missing', () => {
    const verdict = evaluateStoredTester({
      job: job('  '), automationUser: 'report.export', credentialSpecs: reads,
    })
    expect(verdict.issues.join(' ')).toMatch(/no stored Tester/)
  })

  it('names the reason for each dependent spec, including unreadable ones', () => {
    const verdict = evaluateStoredTester({
      job: job('app'),
      automationUser: 'report.export',
      credentialSpecs: [{ path: SPEC, reason: 'unreadable in the worktree' }],
    })
    expect(verdict.issues.join(' ')).toContain(`${SPEC} (unreadable in the worktree)`)
  })

  it('reports a missing automation user instead of matching blank against blank', () => {
    const verdict = evaluateStoredTester({
      job: job(undefined), automationUser: '', credentialSpecs: reads,
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.issues.join(' ')).toMatch(/automation_user/)
  })
})
