// loadHandInputs (SPEC-hand-check "Selection") over a temp profile folder: an earlier open POSSIBLE PROD call that a
// rule already decided as checked (R-HAND, R-DUP: SPEC-duplicates-and-login D1) is skipped with a note, never re-checked.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadHandInputs } from '../../lib/hand/inputs.mjs'
import { DECIDED_BY as HAND_DECIDED_BY } from '../../lib/rules/hand.mjs'
import { PROFILE, caseAt, summaryOf, writeRun } from '../runstate/historyFixtures.mjs'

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

const inputs = () => loadHandInputs({
  runDir: join(root, 'output', 'automation-review', PROFILE.id, '2026-11-23'), run: { runId: CURRENT }, dataRoot: root,
  profile: PROFILE, patterns: [], createdAt: '2026-11-23T06:00:00Z',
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
