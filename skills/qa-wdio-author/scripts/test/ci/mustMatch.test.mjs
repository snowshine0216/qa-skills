import { describe, it, expect } from 'vitest'
import { CONFIG_FILE, SCRIPT_PATH, STORED_BRANCH } from '../../lib/ci/ciConstants.mjs'
import { evaluateMustMatch } from '../../lib/ci/mustMatch.mjs'
import { customAppJob, matchingJob } from './fixtures/canned.mjs'

describe('evaluateMustMatch', () => {
  it('accepts a leaf WorkflowJob with tracer ConfigFile, stored m2021, empty tcList', () => {
    expect(evaluateMustMatch(matchingJob())).toEqual({ ok: true, issues: [] })
  })

  it('treats missing or whitespace-only tcList as empty', () => {
    expect(evaluateMustMatch(matchingJob({ parameters: { tcList: undefined } })).ok).toBe(true)
    expect(evaluateMustMatch(matchingJob({ parameters: { tcList: '  \n' } })).ok).toBe(true)
  })

  it('rejects a non-empty stored tcList', () => {
    const verdict = evaluateMustMatch(matchingJob({ parameters: { tcList: 'BCED-5250_01' } }))
    expect(verdict.ok).toBe(false)
    expect(verdict.issues.join(' ')).toMatch(/tcList/)
  })

  it('rejects MultiJob / folder when leaf is false', () => {
    const verdict = evaluateMustMatch(matchingJob({
      leaf: false,
      _class: 'com.tikal.jenkins.plugins.multijob.MultiJobProject',
    }))
    expect(verdict.ok).toBe(false)
    expect(verdict.issues.join(' ')).toMatch(/leaf/i)
  })

  it('rejects a stored ConfigFile that is not the tracer XML', () => {
    const verdict = evaluateMustMatch(customAppJob())
    expect(verdict.ok).toBe(false)
    expect(verdict.issues.join(' ')).toContain(CONFIG_FILE)
    expect(verdict.issues.join(' ')).toContain('CustomApp.config.xml')
  })

  it('rejects scriptPath and stored Branch mismatches', () => {
    const script = evaluateMustMatch(matchingJob({ scriptPath: 'other/Jenkinsfile' }))
    expect(script.ok).toBe(false)
    expect(script.issues.join(' ')).toContain(SCRIPT_PATH)
    const branch = evaluateMustMatch(matchingJob({ parameters: { Branch: 'develop' } }))
    expect(branch.ok).toBe(false)
    expect(branch.issues.join(' ')).toContain(STORED_BRANCH)
  })

  it('does not compare stored Tester / TestURL / Password', () => {
    const verdict = evaluateMustMatch(matchingJob({
      parameters: { Tester: 'other', TestURL: 'https://example/', Password: 'secret' },
    }))
    expect(verdict.ok).toBe(true)
  })
})
