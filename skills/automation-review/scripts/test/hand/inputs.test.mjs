// loadHandInputs (SPEC-hand-check "Selection") over a temp profile folder: an earlier open POSSIBLE PROD call that a
// rule already decided as checked (R-HAND, R-DUP: SPEC-duplicates-and-login D1) is skipped with a note, never re-checked.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadHandInputs } from '../../lib/hand/inputs.mjs'
import { DECIDED_BY as HAND_DECIDED_BY } from '../../lib/rules/hand.mjs'
import { clearanceEvent } from '../../lib/outcomes/clearance.mjs'
import { PROFILE, SPEC, caseAt, summaryOf, writeOutcomes, writeRun } from '../runstate/historyFixtures.mjs'

const EARLIER = 'reporteditor:2026-11-20'
const CURRENT = 'reporteditor:2026-11-23'
let root

const decision = (decidedBy) => ({
  class: 'POSSIBLE PROD', knownRef: null, decidedBy, prior: null, rulesFired: [decidedBy.slice('rule:'.length)], llm: null, guardrails: [],
  handTo: null, couldBeProduct: true, doubt: null, versions: { pack: '0a1b2c3d', judge: null, synth: null, model: null }, decidedAt: '2026-11-20T02:00:00Z',
})

const earlierCall = (tcId, decidedBy) => {
  const kase = caseAt({ runId: EARLIER, tcId, commit: 'a'.repeat(40), decision: decision(decidedBy) })
  return { kase, entry: { kase, cls: 'POSSIBLE PROD', decidedBy } }
}

const inputs = (extra = {}) => loadHandInputs({
  runDir: join(root, 'output', 'automation-review', PROFILE.id, '2026-11-23'), run: { runId: CURRENT }, dataRoot: root,
  profile: PROFILE, patterns: [], createdAt: '2026-11-23T06:00:00Z', ...extra,
})

beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-hand-inputs-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('loadHandInputs: earlier open calls already checked', () => {
  it('rules/hand.mjs exports DECIDED_BY (rule:R-HAND)', () => {
    expect(HAND_DECIDED_BY).toBe('rule:R-HAND')
  })

  it.each([['rule:R-HAND', 'R-HAND'], ['rule:R-DUP', 'R-DUP']])('a call decided by %s is skipped with a note', async (decidedBy, rule) => {
    const { kase, entry } = earlierCall('BCIN-1_01', decidedBy)
    writeRun(root, '2026-11-20', { summary: summaryOf(EARLIER, [entry]), cases: [kase] })
    const out = await inputs()
    expect(out.earlier).toEqual([])
    expect(out.notes).toContain(`hand: open call ${kase.caseId} skipped: already checked (${rule})`)
  })
})

// #1263 owner decision A: an earlier call a CI pass cleared is not read, not checked, and listed with its reason.
describe('loadHandInputs: earlier open calls a CI pass cleared', () => {
  const PASS_RUN = 'reporteditor:2026-11-22'
  const clearanceFor = (kase, specChanged) => clearanceEvent({
    call: { origin: 'areview', id: kase.caseId, runId: EARLIER, caseKey: kase.caseKey, job: kase.job, tcId: kase.tcId, class: 'POSSIBLE PROD', build: 12, commit: 'a'.repeat(40), libraryVersion: '11.6.1200.01281' },
    pass: { job: kase.job, build: 13, commit: 'b'.repeat(40), libraryVersion: '11.6.1200.01300' },
    specChanged, runId: PASS_RUN, observedAt: '2026-11-22T02:00:00Z',
  })
  const setup = () => {
    const product = earlierCall('BCIN-1_01', 'rule:R-X')
    const both = earlierCall('BCIN-2_01', 'rule:R-X')
    writeRun(root, '2026-11-20', { summary: summaryOf(EARLIER, [product.entry, both.entry]), cases: [product.kase, both.kase] })
    const outcomes = [clearanceFor(product.kase, []), clearanceFor(both.kase, [SPEC])]
    writeOutcomes(root, outcomes)
    return { product: product.kase, both: both.kase, outcomes }
  }

  it('the clearance attributions are product-changed-only and both', () => {
    const { outcomes } = setup()
    expect(outcomes.map((o) => o.value.attribution)).toEqual(['product-changed-only', 'both'])
  })

  it('by default both are left out of `earlier` and listed in `cleared` with the reason', async () => {
    const { product, both, outcomes } = setup()
    const out = await inputs({ outcomes })
    expect(out.earlier).toEqual([])
    expect(out.cleared).toEqual([
      { caseId: product.caseId, tcId: 'BCIN-1_01', passRun: PASS_RUN, attribution: 'product-changed-only', reason: `cleared by CI pass (${PASS_RUN}, product-changed-only)` },
      { caseId: both.caseId, tcId: 'BCIN-2_01', passRun: PASS_RUN, attribution: 'both', reason: `cleared by CI pass (${PASS_RUN}, both)` },
    ])
  })

  it('includeCleared reads the product-changed-only call; the both call stays cleared', async () => {
    const { product, both, outcomes } = setup()
    const out = await inputs({ outcomes, includeCleared: true })
    expect(out.earlier.map((i) => i.kase.caseId)).toEqual([product.caseId])
    expect(out.cleared.map((c) => c.caseId)).toEqual([both.caseId])
  })
})
