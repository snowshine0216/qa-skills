// ADR 0055: the approved-draft gate. Any scan flag or assertion line in the diff → proposal-only (no PR);
// a red, missing or stale local run → failed with the run logs as evidence; otherwise ready.
import { describe, expect, it } from 'vitest'
import { REQUIRED_LOCAL_RUNS, assertionLineFindings, candidateDecision, draftDecision } from '../../lib/approved/draftGate.mjs'

const REV = 'a'.repeat(40)
const patchOf = (path, removed, added) => [
  `diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, '@@ -1 +1 @@',
  ...removed.map((l) => `-${l}`), ...added.map((l) => `+${l}`), '',
].join('\n')

const LOCATOR_PATCH = patchOf('tests/wdio/pageObjects/Menu.js', ["get close() { return $('.old-close') }"], ["get close() { return $('[data-testid=close]') }"])
const ASSERT_PATCH = patchOf('tests/wdio/specs/menu.spec.js', ['await expect(menu.title).toHaveText("A")'], ['await expect(menu.title).toHaveText("B")'])

const validation = { ok: true, errors: [] }
const scan = (flags = 'none', findings = []) => ({ ok: true, findings, safetyScan: { candidateRevision: REV, flags } })
const green = (n) => ({ n, exitCode: 0, green: true, reason: 'local-green', log: `work/local-run-${n}.log` })
const localRuns = (runs = [green(1), green(2), green(3)], candidateRevision = REV) => ({ candidateRevision, runs })
const plannedProposal = { kind: 'assertion', summary: 'expect the renamed menu title' }

describe('assertionLineFindings', () => {
  it('finds no assertion line in a locator change', () => {
    expect(assertionLineFindings(LOCATOR_PATCH)).toEqual([])
  })

  it('finds a changed expect line in a spec', () => {
    expect(assertionLineFindings(ASSERT_PATCH)).toEqual([{ path: 'tests/wdio/specs/menu.spec.js' }])
  })

  it('ignores comment lines and files outside the test scripts', () => {
    const comment = patchOf('tests/wdio/specs/menu.spec.js', ['// expect(a).toBe(1)'], ['// expect(a).toBe(2)'])
    const markdown = patchOf('tests/wdio/README.md', ['expect(a)'], ['expect(b)'])
    expect(assertionLineFindings(comment + markdown)).toEqual([])
  })
})

describe('candidateDecision', () => {
  it('a clean, valid candidate may go on to the local runs', () => {
    expect(candidateDecision({ validation, scan: scan(), assertionFindings: [], proposals: [plannedProposal] }))
      .toEqual({ status: 'candidate', proposals: [plannedProposal] })
  })

  it('a failed validation is failed with its errors', () => {
    const d = candidateDecision({ validation: { ok: false, errors: ['undeclared change tests/wdio/x.js'] }, scan: scan(), assertionFindings: [], proposals: [] })
    expect(d).toMatchObject({ status: 'failed', reason: expect.stringMatching(/^validate: undeclared change/) })
  })

  it('every flagged kind makes the attempt proposal-only, the flags listed as proposals', () => {
    for (const flag of ['wait_or_sleep_added', 'timeout_increased', 'retry_added', 'test_skipped', 'product_code_touched']) {
      const d = candidateDecision({ validation, scan: scan([flag], [{ flag, path: 'tests/wdio/specs/a.spec.js' }]), assertionFindings: [], proposals: [plannedProposal] })
      expect(d.status).toBe('proposal-only')
      expect(d.reason).toMatch(new RegExp(`safety scan flagged ${flag}`))
      expect(d.proposals).toEqual([plannedProposal, { kind: 'flagged', flag, summary: `${flag} in tests/wdio/specs/a.spec.js (not implemented unattended)` }])
    }
  })

  it('an assertion flag is an assertion proposal', () => {
    const d = candidateDecision({ validation, scan: scan(['assertion_loosened'], [{ flag: 'assertion_loosened', path: 'tests/wdio/specs/a.spec.js' }]), assertionFindings: [], proposals: [] })
    expect(d.proposals).toEqual([{ kind: 'assertion', flag: 'assertion_loosened', summary: 'assertion_loosened in tests/wdio/specs/a.spec.js (not implemented unattended)' }])
  })

  it('an assertion line in the diff is proposal-only even without a scan flag', () => {
    const d = candidateDecision({ validation, scan: scan(), assertionFindings: [{ path: 'tests/wdio/specs/menu.spec.js' }], proposals: [] })
    expect(d).toEqual({
      status: 'proposal-only', reason: 'the candidate changes an assertion line (tests/wdio/specs/menu.spec.js); approved-draft implements locator and interaction-step changes only',
      proposals: [{ kind: 'assertion', summary: 'assertion line changed in tests/wdio/specs/menu.spec.js (not implemented unattended)' }],
    })
  })

  it('a refused scan is failed', () => {
    const d = candidateDecision({ validation, scan: { ok: false, errors: ['the candidate has no changes against the base; check --base'] }, assertionFindings: [], proposals: [] })
    expect(d).toMatchObject({ status: 'failed', reason: 'scan: the candidate has no changes against the base; check --base' })
  })
})

describe('draftDecision', () => {
  const input = (extra) => ({ validation, scan: scan(), assertionFindings: [], proposals: [plannedProposal], localRuns: localRuns(), ...extra })

  it(`${REQUIRED_LOCAL_RUNS} green local runs of the candidate → ready`, () => {
    expect(draftDecision(input())).toEqual({ status: 'ready', proposals: [plannedProposal], evidence: ['work/local-run-1.log', 'work/local-run-2.log', 'work/local-run-3.log'] })
  })

  it('a red local run → failed, no PR, the logs as evidence', () => {
    const red = { n: 2, exitCode: 1, green: false, reason: 'missing 👉✅ for [TC85654]', log: 'work/local-run-2.log' }
    expect(draftDecision(input({ localRuns: localRuns([green(1), red]) }))).toEqual({
      status: 'failed', reason: 'local headless run 2 red: missing 👉✅ for [TC85654]', proposals: [plannedProposal],
      evidence: ['work/local-run-1.log', 'work/local-run-2.log'],
    })
  })

  it('fewer than the required clean runs → failed', () => {
    expect(draftDecision(input({ localRuns: localRuns([green(1)]) }))).toMatchObject({ status: 'failed', reason: `local headless runs: 1 of ${REQUIRED_LOCAL_RUNS} clean` })
  })

  it('no local run, or runs of another revision → failed', () => {
    expect(draftDecision(input({ localRuns: null }))).toMatchObject({ status: 'failed', reason: 'no local headless run of the candidate' })
    expect(draftDecision(input({ localRuns: localRuns(undefined, 'b'.repeat(40)) }))).toMatchObject({ status: 'failed', reason: `the local runs are not of the candidate ${REV}` })
  })

  it('a flagged candidate stays proposal-only whatever the local runs say', () => {
    const flagged = scan(['retry_added'], [{ flag: 'retry_added', path: 'tests/wdio/wdio.conf.ts' }])
    expect(draftDecision(input({ scan: flagged, localRuns: null })).status).toBe('proposal-only')
  })
})
