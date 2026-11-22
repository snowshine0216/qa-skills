// The fix agent's hand evidence (owner ask 2026-11-21: the hand check's diagnosis is what the fixer needs), pure:
// the newest hand result of the case's caseKey across the profile's runs of the hand window (run.json hand.results,
// as actions/indicators reads this run's hand check), the prompt line naming its files, the public case's `hand`
// overridden by it, and the extra Read rules session D needs when it lives in another run folder.
import { describe, expect, it } from 'vitest'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import {
  handCandidate, handEvidenceLines, handEvidenceOf, handReadRules, inHandWindow, newestRunFirst, withNewestHand,
} from '../../lib/fix/handEvidence.mjs'

const KEY = 'wdio-jenkins:LibraryWeb_Report_UndoRedo:TC97485_18'
const OWN = `reporteditor:2026-11-21:${KEY}`
const LATER = `reporteditor:2026-11-21-2:${KEY}`
const runDirOf = (runId) => `/data/output/automation-review/reporteditor/${runId.split(':')[1]}`
const result = (caseId, extra = {}) => ({
  caseId, slug: slug(caseId), siblings: [], verdict: 'FAIL SCRIPT', when: '2026-11-21', notes: 'the 9th undo already restores Top=5', status: 'checked', ...extra,
})
const run = (runId, handResults) => ({ runId, runDir: runDirOf(runId), handResults })

describe('handCandidate', () => {
  it('the run\'s hand result of the caseKey, as the representative or as a sibling (string or { caseId })', () => {
    expect(handCandidate(run('reporteditor:2026-11-21', [result(OWN)]), KEY)).toEqual({
      runId: 'reporteditor:2026-11-21', runDir: runDirOf('reporteditor:2026-11-21'), caseId: OWN, slug: slug(OWN),
      verdict: 'FAIL SCRIPT', when: '2026-11-21', notes: 'the 9th undo already restores Top=5',
    })
    expect(handCandidate(run('reporteditor:2026-11-21-2', [result(LATER, { siblings: [{ caseId: OWN }] })]), KEY)).toMatchObject({ caseId: LATER })
    expect(handCandidate(run('reporteditor:2026-11-21-2', [result(LATER, { siblings: [OWN] })]), 'x:y:z')).toBeNull()
  })

  it('none for a result without verdict / when, or whose slug is not its caseId\'s (never a path like hand/secrets)', () => {
    expect(handCandidate(run('reporteditor:2026-11-21', [result(OWN, { verdict: null })]), KEY)).toBeNull()
    expect(handCandidate(run('reporteditor:2026-11-21', [result(OWN, { slug: 'secrets' })]), KEY)).toBeNull()
    expect(handCandidate(run('reporteditor:2026-11-21', [result(OWN, { slug: '../cases/x' })]), KEY)).toBeNull()
    expect(handCandidate(run('reporteditor:2026-11-21', null), KEY)).toBeNull()
  })

  it('a verdict is kept only in its plain form; notes only when text', () => {
    expect(handCandidate(run('reporteditor:2026-11-21', [result(OWN, { verdict: 'FAIL `rm -rf`\nX', notes: 7 })]), KEY))
      .toMatchObject({ verdict: 'unknown', notes: null })
    expect(handCandidate(run('reporteditor:2026-11-21', [result(OWN, { verdict: 'INCONCLUSIVE (unresolved openUrl)' })]), KEY))
      .toMatchObject({ verdict: 'INCONCLUSIVE (unresolved openUrl)' })
  })
})

describe('the hand window', () => {
  const own = { profile: 'reporteditor', reviewDate: '2026-11-21', n: 1 }
  it('runs of the profile reviewed within the open-call window of the case\'s run, before or after it', () => {
    expect(inHandWindow(own)({ profile: 'reporteditor', reviewDate: '2026-11-21', n: 2 })).toBe(true)
    expect(inHandWindow(own)({ profile: 'reporteditor', reviewDate: '2026-10-22', n: 1 })).toBe(true)
    expect(inHandWindow(own)({ profile: 'reporteditor', reviewDate: '2026-10-21', n: 1 })).toBe(false)
    expect(inHandWindow(own)({ profile: 'reporteditor', reviewDate: '2026-12-21', n: 1 })).toBe(true)
    expect(inHandWindow(own)({ profile: 'reporteditor', reviewDate: '2026-12-22', n: 1 })).toBe(false)
    expect(inHandWindow(own)({ profile: 'afternoon', reviewDate: '2026-11-21', n: 1 })).toBe(false)
  })

  it('newest run first: the later review date, then the higher run number', () => {
    const ids = [{ reviewDate: '2026-11-20', n: 1 }, { reviewDate: '2026-11-21', n: 1 }, { reviewDate: '2026-11-21', n: 2 }]
    expect(ids.toSorted(newestRunFirst)).toEqual([ids[2], ids[1], ids[0]])
  })
})

describe('handEvidenceOf', () => {
  it('the hand result file, the REPRO.md and the evidence folder of the candidate', () => {
    const c = handCandidate(run('reporteditor:2026-11-21-2', [result(LATER)]), KEY)
    const dir = runDirOf('reporteditor:2026-11-21-2')
    expect(handEvidenceOf(c)).toEqual({
      ...c, result: `${dir}/hand/${slug(LATER)}.json`, folder: `${dir}/hand/${slug(LATER)}`, repro: `${dir}/hand/${slug(LATER)}/REPRO.md`,
    })
  })
})

describe('handEvidenceLines', () => {
  const evidence = handEvidenceOf(handCandidate(run('reporteditor:2026-11-21-2', [result(LATER)]), KEY))

  it('names the hand result with its verdict, the REPRO.md and the evidence folder (step logs, screenshots)', () => {
    const line = handEvidenceLines(evidence)
    expect(line.startsWith('- hand result (the newest hand check of this TC):')).toBe(true)
    expect(line).toContain(`\`${evidence.result}\``)
    expect(line).toContain('verdict `FAIL SCRIPT` (2026-11-21, run `reporteditor:2026-11-21-2`)')
    expect(line).toContain(`REPRO.md: \`${evidence.repro}\``)
    expect(line).toContain(`evidence folder: \`${evidence.folder}\` (the \`attempt-<n>.json\` step logs and \`attempt-<n>.png\` screenshots)`)
    expect(line).not.toMatch(/secrets|cases\//)
    expect(line).not.toContain(evidence.notes)
  })

  it('REPRO.md none when the check wrote none; "hand evidence: none" without a hand result', () => {
    expect(handEvidenceLines({ ...evidence, repro: null })).toContain('REPRO.md: none')
    expect(handEvidenceLines(null)).toBe('- hand evidence: none')
  })
})

describe('withNewestHand', () => {
  const kase = { caseId: OWN, hand: { verdict: 'INCONCLUSIVE (unresolved openUrl)', when: '2026-11-20', class: null, source: 'outcome' } }
  const evidence = handEvidenceOf(handCandidate(run('reporteditor:2026-11-21-2', [result(LATER)]), KEY))

  it('the case\'s hand overridden by the newest hand result (verdict, when, notes), the case itself untouched', () => {
    expect(withNewestHand(kase, evidence)).toEqual({
      caseId: OWN,
      hand: { verdict: 'FAIL SCRIPT', when: '2026-11-21', class: null, source: 'hand-check', notes: 'the 9th undo already restores Top=5', runId: 'reporteditor:2026-11-21-2' },
    })
    expect(kase.hand.verdict).toBe('INCONCLUSIVE (unresolved openUrl)')
  })

  it('the case as it is without a hand result', () => {
    expect(withNewestHand(kase, null)).toBe(kase)
  })
})

describe('handReadRules', () => {
  const evidence = handEvidenceOf(handCandidate(run('reporteditor:2026-11-21-2', [result(LATER)]), KEY))

  it('a hand result in another run folder: Read of its result file and evidence folder only', () => {
    expect(handReadRules(evidence, runDirOf('reporteditor:2026-11-21'))).toEqual([`Read(/${evidence.result})`, `Read(/${evidence.folder}/**)`])
  })

  it('nothing when it is in the case\'s run folder (already readable) or there is none', () => {
    expect(handReadRules(evidence, runDirOf('reporteditor:2026-11-21-2'))).toEqual([])
    expect(handReadRules(null, runDirOf('reporteditor:2026-11-21'))).toEqual([])
  })
})
