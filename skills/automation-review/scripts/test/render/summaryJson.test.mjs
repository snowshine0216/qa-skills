import { describe, it, expect } from 'vitest'
import { validateRunSummary, hasSecret } from '../../../../../lib/qa-review/index.mjs'
import { buildModel } from '../../lib/render/model.mjs'
import { buildSummary } from '../../lib/render/summaryJson.mjs'
import { buildPackets } from '../../lib/handoff/packets.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { syntheticInput } from './fixtures/synthetic.mjs'
import { ruleDecided } from './fixtures/ruleDecided.mjs'

const SHA = 'a'.repeat(64)
const QUALITY = { placeholders: 0, casesTotal: 0, casesFullyResolved: 0, possibleProdFullyResolved: 0, visualCases: 0, visualCasesWithShots: 0, unresolvedByField: {} }
const summaryOf = (input) => buildSummary({ model: buildModel(input), quality: QUALITY, times: input.times, sha256: SHA })

describe('buildSummary', () => {
  it('builds a valid public RunSummary for the example run', () => {
    const s = summaryOf(exampleInput())
    expect(validateRunSummary(s).errors).toEqual([])
    expect(hasSecret(s)).toBe(false)
    expect(s).toMatchObject({
      apiVersion: 'qa-review/v1', kind: 'RunSummary', runId: 'afternoon:2026-11-20', profile: 'afternoon', adapter: 'wdio-jenkins',
      reviewDate: '2026-11-20', timeZone: 'Asia/Shanghai', generatedAt: '2026-11-20T02:10:00Z',
      counts: { overall: 4, passed: 1, failed: 1, unstable: 1, notAssessed: 1, running: 0 },
      patternNotes: [], rendered: { html: 'report.html', sha256: SHA },
      handoff: { qaTest: ['afternoon:2026-11-20:wdio-jenkins:LibraryHomePage_WDIO:TC99187_04'], fix: ['afternoon:2026-11-20:wdio-jenkins:DossierAuthoring_WDIO:BCIN-152_01'], diagnose: [], jira: [] },
    })
    expect(s.sources).toEqual([
      { kind: 'jenkins-view', name: 'LibraryHome', url: 'https://ci.example.test/view/LibraryHome/' },
      { kind: 'jenkins-view', name: 'ReportEditor', url: 'https://ci.example.test/view/ReportEditor/' },
    ])
    expect(s.environment).toEqual({
      libraryVersions: ['11.6.1200.00940'], iServerVersions: ['11.6.1200.00940'],
      testRepoCommits: ['4f1d2c3b9a8e7d6c5b4a39281706f5e4d3c2b1a0', '7c8d9e0f1a2b3c4d5e6f708192a3b4c5d6e7f809'],
    })
    expect(s.phases.map((p) => p.name)).toEqual(['gather', 'extract', 'rules', 'judge', 'render'])
    expect(s.cases.find((c) => c.tcId === 'BCIN-7840_10')).toEqual({
      caseId: 'afternoon:2026-11-20:wdio-jenkins:DossierAuthoring_WDIO:BCIN-7840_10', caseKey: 'wdio-jenkins:DossierAuthoring_WDIO:BCIN-7840_10',
      tcId: 'BCIN-7840_10', job: 'DossierAuthoring_WDIO', build: 455, class: 'KNOWN', knownRef: 'BCIN-10526', decidedBy: 'rule:R-KNOWN', card: 'c2', handTo: null,
      actions: { ticket: { state: 'not-needed' }, fix: { state: 'not-needed' } },
    })
  })

  it('lists undecided cases as NOT ASSESSED, decidedBy null, and validates with children added to jobs', () => {
    const s = summaryOf(syntheticInput())
    expect(validateRunSummary(s).errors).toEqual([])
    expect(s.cases.every((c) => c.class === 'NOT ASSESSED' && c.decidedBy === null && c.handTo === null)).toBe(true)
    expect(s.jobs.map((j) => j.job)).toContain('Child_WDIO')
    expect(s.counts).toEqual({ overall: 7, passed: 1, failed: 2, unstable: 1, notAssessed: 2, running: 1 })
  })

  it('carries class and decidedBy of rule-decided cases', () => {
    const input = syntheticInput()
    const cases = input.cases.map((c) => (c.tcId === 'BCIN-5_01' ? ruleDecided(c) : c))
    const s = summaryOf({ ...input, cases })
    expect(validateRunSummary(s).errors).toEqual([])
    expect(s.cases.find((c) => c.tcId === 'BCIN-5_01')).toMatchObject({ class: 'ENV', decidedBy: 'rule:R-ENV-NETWORK', handTo: null })
  })

  it('handoff lists = the eligible caseIds per target from gateFor, as the packets have them (T15)', () => {
    const input = exampleInput()
    const s = summaryOf(input)
    const out = buildPackets(input.cases, { runId: input.run.runId, profile: input.profile, patterns: ['save'], params: {}, approvals: [], createdAt: '2026-11-20T02:10:00Z' })
    expect(s.handoff).toEqual(out.lists)
  })

  it('lists a hand-confirmed FAIL PRODUCT case under diagnose and jira (T15)', () => {
    const input = exampleInput()
    const target = input.cases.find((c) => c.decision?.class === 'POSSIBLE PROD')
    const hand = { verdict: 'FAIL PRODUCT', when: '2026-11-19', source: 'hand', runId: 'afternoon:2026-11-19' }
    const cases = input.cases.map((c) => (c.caseId === target.caseId ? { ...c, hand } : c))
    const s = summaryOf({ ...input, cases })
    expect(validateRunSummary(s).errors).toEqual([])
    expect(s.handoff).toMatchObject({ qaTest: [], diagnose: [target.caseId], jira: [target.caseId] })
  })

  it('carries cases[].actions derived from the action inputs (SPEC-actions F3)', () => {
    const input = exampleInput()
    const prod = input.cases.find((c) => c.decision?.class === 'POSSIBLE PROD')
    const script = input.cases.find((c) => c.decision?.class === 'SCRIPT')
    const hand = { verdict: 'FAIL PRODUCT', when: '2026-11-19', source: 'hand', runId: 'afternoon:2026-11-19' }
    const cases = input.cases.map((c) => (c.caseId === prod.caseId ? { ...c, hand } : c))
    const approvals = [{ apiVersion: 'qa-review/v1', kind: 'Approval', caseId: script.caseId, for: 'fix', note: 'go', approvedAt: '2026-11-20T03:00:00Z', by: 'owner' }]
    const s = summaryOf({ ...input, cases, actionInputs: { approvals, outcomes: [], results: {}, repro: {} } })
    expect(validateRunSummary(s).errors).toEqual([])
    expect(s.cases.find((c) => c.caseId === prod.caseId).actions).toEqual({ ticket: { state: 'awaiting-approval' }, fix: { state: 'not-needed' } })
    expect(s.cases.find((c) => c.caseId === script.caseId).actions.fix.state).toBe(script.decision.couldBeProduct ? 'held' : 'approved')
    expect(s.cases.every((c) => c.actions && !('evidence' in c.actions))).toBe(true)
  })

  it('without the gathered child in jobs the MultiJob invariant would break', () => {
    const input = syntheticInput()
    const noChild = { ...input, run: { ...input.run, gather: { ...input.run.gather, childBuilds: [] } } }
    const result = validateRunSummary(summaryOf(noChild))
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/distinct failed jobs among cases \(3\) must equal failed \+ unstable \(2\)/)
  })
})
