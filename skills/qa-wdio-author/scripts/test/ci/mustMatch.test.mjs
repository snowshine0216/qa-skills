import { describe, it, expect } from 'vitest'
import { evaluateMustMatch } from '../../lib/ci/mustMatch.mjs'
import { customAppJob, matchingJob, SQL_VIEW_IDENTITY } from './fixtures/canned.mjs'

const IDENTITY = SQL_VIEW_IDENTITY

describe('evaluateMustMatch', () => {
  it('accepts a leaf WorkflowJob with contract ConfigFile, stored base, empty tcList', () => {
    expect(evaluateMustMatch(matchingJob(IDENTITY), IDENTITY)).toEqual({ ok: true, issues: [] })
  })

  it('treats missing or whitespace-only tcList as empty', () => {
    expect(evaluateMustMatch(
      matchingJob(IDENTITY, { parameters: { tcList: undefined } }),
      IDENTITY,
    ).ok).toBe(true)
    expect(evaluateMustMatch(
      matchingJob(IDENTITY, { parameters: { tcList: '  \n' } }),
      IDENTITY,
    ).ok).toBe(true)
  })

  it('rejects a non-empty stored tcList', () => {
    const verdict = evaluateMustMatch(
      matchingJob(IDENTITY, { parameters: { tcList: 'TC81200_1' } }),
      IDENTITY,
    )
    expect(verdict.ok).toBe(false)
    expect(verdict.issues.join(' ')).toMatch(/tcList/)
  })

  it('rejects MultiJob / folder when leaf is false', () => {
    const verdict = evaluateMustMatch(matchingJob(IDENTITY, {
      leaf: false,
      _class: 'com.tikal.jenkins.plugins.multijob.MultiJobProject',
    }), IDENTITY)
    expect(verdict.ok).toBe(false)
    expect(verdict.issues.join(' ')).toMatch(/leaf/i)
  })

  it('rejects a stored ConfigFile that is not the contract basename', () => {
    const verdict = evaluateMustMatch(customAppJob(IDENTITY), IDENTITY)
    expect(verdict.ok).toBe(false)
    expect(verdict.issues.join(' ')).toContain(IDENTITY.configFile)
    expect(verdict.issues.join(' ')).toContain('CustomApp.config.xml')
  })

  it('rejects scriptPath and stored Branch mismatches', () => {
    const script = evaluateMustMatch(
      matchingJob(IDENTITY, { scriptPath: 'other/Jenkinsfile' }),
      IDENTITY,
    )
    expect(script.ok).toBe(false)
    expect(script.issues.join(' ')).toContain(IDENTITY.scriptPath)
    const branch = evaluateMustMatch(
      matchingJob(IDENTITY, { parameters: { Branch: 'develop' } }),
      IDENTITY,
    )
    expect(branch.ok).toBe(false)
    expect(branch.issues.join(' ')).toContain(IDENTITY.storedBranch)
  })

  it('does not compare stored Tester / TestURL / Password (Tester is evaluateStoredTester)', () => {
    const verdict = evaluateMustMatch(matchingJob(IDENTITY, {
      parameters: { Tester: 'other', TestURL: 'https://example/', Password: 'secret' },
    }), IDENTITY)
    expect(verdict.ok).toBe(true)
  })

  it('fails when identity scriptPath, configFile, or storedBranch is blank', () => {
    const job = { leaf: true, parameters: {} }
    const missing = evaluateMustMatch(job, {})
    expect(missing.ok).toBe(false)
    expect(missing.issues.join(' ')).toMatch(/scriptPath/i)
    expect(missing.issues.join(' ')).toMatch(/configFile/i)
    expect(missing.issues.join(' ')).toMatch(/stored Branch|storedBranch|Branch/i)
    const blank = evaluateMustMatch(job, {
      scriptPath: '  ',
      configFile: '',
      storedBranch: null,
    })
    expect(blank.ok).toBe(false)
  })
})
