import { describe, it, expect } from 'vitest'
import { validateOutcome } from '../../../../../lib/qa-review/index.mjs'
import { clearanceEvent, gitQueryOf, planClearance, specChangedOf } from '../../lib/outcomes/clearance.mjs'

const RUN_1 = 'reporteditor:2026-11-18'
const RUN_2 = 'reporteditor:2026-11-19'
const KEY = 'wdio-jenkins:Menubar:TC85654'
const SPEC = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js'
const HELPER = 'tests/wdio/pageObjects/report/reportEditor/ReportMenubar.js'
const FAIL_SHA = '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e'
const PASS_SHA = '1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e'

const call = (over = {}) => ({
  origin: 'areview', id: `${RUN_1}:${KEY}`, runId: RUN_1, caseKey: KEY, job: 'Menubar', tcId: 'TC85654', reviewDate: '2026-11-18',
  class: 'POSSIBLE PROD', build: 1031, spec: SPEC, paths: [HELPER, SPEC], commit: FAIL_SHA, libraryVersion: '11.6.1100.01311', ...over,
})
const pass = (over = {}) => ({
  job: 'Menubar', build: 1040, result: 'SUCCESS', completed: true, uncertain: false, specs: [{ path: SPEC, status: 'PASSED' }],
  failedTcIds: [], failedSpecs: [], commit: PASS_SHA, libraryVersion: '11.6.1100.01311', ...over,
})
const grok = call({ origin: 'grok', id: 'pipeline-tc:2026-11-17:Menubar:TC85654', runId: null, reviewDate: '2026-11-17', build: 1030, spec: 'ReportEditor_menubar.spec.js', paths: null, commit: null, libraryVersion: null })

const event = (c, p, specChanged) => clearanceEvent({ call: c, pass: p, specChanged, runId: RUN_2, observedAt: '2026-11-19T05:00:00Z' })

describe('gitQueryOf (pure)', () => {
  it('asks for the call commit .. pass commit over the spec and its helpers', () => {
    expect(gitQueryOf(call(), pass())).toEqual({ from: FAIL_SHA, to: PASS_SHA, paths: [HELPER, SPEC] })
  })
  it('falls back to the spec path that ran when the call has no saved paths (a Grok call)', () => {
    expect(gitQueryOf({ ...grok, commit: FAIL_SHA }, pass())).toEqual({ from: FAIL_SHA, to: PASS_SHA, paths: [SPEC] })
  })
  it('is null when either commit is unknown (never guessed)', () => {
    expect(gitQueryOf(call({ commit: null }), pass())).toBeNull()
    expect(gitQueryOf(call(), pass({ commit: null }))).toBeNull()
  })
})

describe('specChangedOf (pure)', () => {
  it('same commit → [], no query → null, a git answer → that answer, a failed git → null', () => {
    expect(specChangedOf({ from: 'a1b2c3d', to: 'a1b2c3d', paths: [SPEC] }, undefined)).toEqual([])
    expect(specChangedOf(null, [SPEC])).toBeNull()
    expect(specChangedOf({ from: FAIL_SHA, to: PASS_SHA, paths: [SPEC] }, [SPEC])).toEqual([SPEC])
    expect(specChangedOf({ from: FAIL_SHA, to: PASS_SHA, paths: [SPEC] }, null)).toBeNull()
  })
})

describe('clearanceEvent: one valid Outcome per (open call, pass) with every attribution (pure)', () => {
  it.each([
    ['test-changed-only', [SPEC], '11.6.1100.01311'],
    ['product-changed-only', [], '11.6.1100.01400'],
    ['both', [SPEC], '11.6.1100.01400'],
    ['neither', [], '11.6.1100.01311'],
  ])('%s', (attribution, specChanged, toVersion) => {
    const e = event(call(), pass({ libraryVersion: toVersion }), specChanged)
    expect(validateOutcome(e).errors).toEqual([])
    expect(e).toMatchObject({
      kind: 'Outcome', caseKey: KEY, settles: `${RUN_1}:${KEY}`, event: 'clearance', source: { kind: 'review-run', ref: RUN_2 },
      value: {
        call: `${RUN_1}:${KEY}`, callClass: 'POSSIBLE PROD', failRun: RUN_1, passRun: RUN_2, failCommit: FAIL_SHA, passCommit: PASS_SHA,
        failBuild: { job: 'Menubar', number: 1031 }, passBuild: { job: 'Menubar', number: 1040 },
        specChanged, productVersion: { from: '11.6.1100.01311', to: toVersion }, attribution,
      },
    })
  })

  it('records what is known for a Grok call: settles null, unknown commit and Library → attribution null', () => {
    const e = event(grok, pass(), null)
    expect(validateOutcome(e).errors).toEqual([])
    expect(e.settles).toBeNull()
    expect(e.value).toMatchObject({ call: grok.id, failRun: 'grok:2026-11-17', failCommit: null, specChanged: null, productVersion: { from: null, to: '11.6.1100.01311' }, attribution: null })
  })
})

describe('planClearance: open calls seen passing that have no clearance yet (pure)', () => {
  const clearanceOn = (id) => ({ event: 'clearance', value: { call: id } })
  it('pairs each passing call with its pass and git query; one event per call ever', () => {
    const other = call({ id: `${RUN_1}:wdio-jenkins:Menubar:TC1`, tcId: 'TC1', caseKey: 'wdio-jenkins:Menubar:TC1' })
    const plan = planClearance({ openCalls: [call(), other], observations: [pass()], outcomes: [clearanceOn(other.id)] })
    expect(plan).toEqual([{ call: call(), pass: pass(), query: { from: FAIL_SHA, to: PASS_SHA, paths: [HELPER, SPEC] } }])
  })

  it('a call with no pass evidence is not planned', () => {
    expect(planClearance({ openCalls: [call({ job: 'Other' })], observations: [pass()], outcomes: [] })).toEqual([])
  })
})
