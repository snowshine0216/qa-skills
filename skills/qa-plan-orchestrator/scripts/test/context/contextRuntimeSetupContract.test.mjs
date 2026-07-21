import { describe, it, expect } from 'vitest'
import { evaluateRuntimeSetup } from '../../lib/context/contextRuntimeSetupContract.mjs'

function validEntry(overrides = {}) {
  return {
    source_family: 'jira',
    approved_skill: 'jira-cli',
    status: 'pass',
    availability_validation: 'checked via jira-cli whoami',
    auth_validation: 'checked via jira-cli whoami',
    route_approved: true,
    reference_classifications: ['primary'],
    ...overrides,
  }
}

describe('evaluateRuntimeSetup', () => {
  it('passes for one fully-compliant primary entry', () => {
    const result = evaluateRuntimeSetup({ requestedSourceFamilies: ['jira'], setupEntries: [validEntry()] })
    expect(result).toEqual({ ok: true, failures: [], hasSupportingArtifacts: false })
  })

  it('flags a missing source-family entry and requires at least one primary reference', () => {
    const result = evaluateRuntimeSetup({ requestedSourceFamilies: ['jira'], setupEntries: [] })
    expect(result.ok).toBe(false)
    expect(result.failures).toContain('Missing runtime setup entry for source family: jira')
    expect(result.failures).toContain('Runtime setup must identify at least one primary reference across requested sources.')
  })

  it('flags a duplicate entry for the same source family', () => {
    const result = evaluateRuntimeSetup({ requestedSourceFamilies: ['jira'], setupEntries: [validEntry(), validEntry()] })
    expect(result.failures.some((f) => /Duplicate runtime setup entry/.test(f))).toBe(true)
  })

  it('flags a disapproved skill, a non-pass status, and missing availability/auth validation', () => {
    const entry = validEntry({ approved_skill: 'browser', status: 'fail', availability_validation: '', auth_validation: '' })
    const result = evaluateRuntimeSetup({ requestedSourceFamilies: ['jira'], setupEntries: [entry] })
    expect(result.failures.some((f) => /must use one of \[jira-cli\]/.test(f))).toBe(true)
    expect(result.failures.some((f) => /must have pass status/.test(f))).toBe(true)
    expect(result.failures.some((f) => /how availability was validated/.test(f))).toBe(true)
    expect(result.failures.some((f) => /how auth\/access was validated/.test(f))).toBe(true)
  })

  it('flags a missing routeApproved flag when availability validation is required', () => {
    const entry = validEntry({ route_approved: false })
    const result = evaluateRuntimeSetup({ requestedSourceFamilies: ['jira'], setupEntries: [entry] })
    expect(result.failures.some((f) => /canonical route as approved/.test(f))).toBe(true)
  })

  it('flags missing and invalid classifications, and reports hasSupportingArtifacts from a supporting entry', () => {
    const noClass = validEntry({ reference_classifications: [] })
    const result1 = evaluateRuntimeSetup({ requestedSourceFamilies: ['jira'], setupEntries: [noClass] })
    expect(result1.failures.some((f) => /must classify references as primary and\/or supporting/.test(f))).toBe(true)

    const badClass = validEntry({ reference_classifications: ['primary', 'bogus'] })
    const result2 = evaluateRuntimeSetup({ requestedSourceFamilies: ['jira'], setupEntries: [badClass] })
    expect(result2.failures.some((f) => /invalid classifications: bogus/.test(f))).toBe(true)

    const supporting = validEntry({ source_family: 'confluence', approved_skill: 'confluence', reference_classifications: ['primary', 'supporting'] })
    const result3 = evaluateRuntimeSetup({ requestedSourceFamilies: ['confluence'], setupEntries: [supporting] })
    expect(result3.hasSupportingArtifacts).toBe(true)
  })

  it('flags an unapproved source family with no matching rule', () => {
    const result = evaluateRuntimeSetup({ requestedSourceFamilies: ['unknown'], setupEntries: [{ source_family: 'unknown', reference_classifications: ['primary'] }] })
    expect(result.failures).toContain('No approved source rule defined for source family: unknown')
  })
})
