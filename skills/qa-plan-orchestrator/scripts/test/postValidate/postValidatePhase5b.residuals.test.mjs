// #961 residual rule + #958 stall rule at the phase-5b boundary, against
// materialized review outputs (audit + delta + drafts) in a real temp run dir.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase5b } from '../../lib/postValidate/postValidatePhase5b.mjs'
import { Phase5bReviewReturn } from '../../lib/postValidate/phase5bCompletionPolicy.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { acceptanceCovers } from '../../lib/stall/phase5bStallRule.mjs'
import { existsSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const BEFORE = [
  '- Sorting', '    - Ascending',
  '        - <P1> scenario alpha', '            - Applies to: Library-Report/grid',
  '            - Open the grid and sort ascending', '                - Rows appear in ascending order', '',
].join('\n')
const after = (n) => BEFORE.replace('ascending order', `ascending order (rewrite ${n})`)

const audit = (failing) => [
  '## Checkpoint Summary',
  '| group | checkpoint | status | evidence | required_action |',
  '| --- | --- | --- | --- | --- |',
  ...Array.from({ length: 17 }, (_, i) => {
    const id = i + 1
    return failing.includes(id)
      ? `| quality | Checkpoint ${id} | fail | draft | tighten wording ${id} |`
      : `| quality | Checkpoint ${id} | pass | draft | none |`
  }),
  '| readiness | supporting_context_and_gap_readiness | pass | no supporting issues requested | none |',
  '', '## Release Recommendation', '', '- Iterate.', '',
].join('\n')

const deltaReturn = (failing) => [
  '## Blocking Checkpoint Resolution',
  ...(failing.length
    ? ['| finding_id | owner | evidence | required_resolution | change_summary | status |', '| --- | --- | --- | --- | --- | --- |',
      ...failing.map((id) => `| P5B-CP${String(id).padStart(2, '0')} | phase5b | draft | tighten wording ${id} | reworded | open |`)]
    : ['- none']),
  '## Advisory Checkpoint Resolution', '- none',
  '## Final Disposition', '- return phase5b', '',
].join('\n')

let runDir
afterEach(() => { vi.restoreAllMocks(); if (runDir) rmSync(runDir, { recursive: true, force: true }); runDir = undefined })

function seed(featureId) {
  runDir = mkdtempSync(join(tmpdir(), 'phase5b-residual-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, generator: 'simplified' }))
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), BEFORE)
}

async function round(featureId, n, failing) {
  writeFileSync(join(runDir, 'drafts', `qa_plan_phase5b_r${n}.md`), after(n))
  writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), audit(failing))
  writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), deltaReturn(failing))
  return postValidatePhase5b(featureId, runDir, await loadState(featureId, runDir))
}

const ACCEPT = 'phase5b_residual_acceptance.json'
const accept = (value) => writeFileSync(join(runDir, 'context', ACCEPT), JSON.stringify({ accepted_checkpoints: value }))

describe('phase 5b residual acceptance file', () => {
  it('requires an array of strings and matches checkpoint names exactly', () => {
    expect(acceptanceCovers('Checkpoint 1, Checkpoint 2', ['Checkpoint 1'])).toBe(false)
    expect(acceptanceCovers(['Checkpoint 1', 7], ['Checkpoint 1'])).toBe(false)
    expect(acceptanceCovers(['Checkpoint 1'], ['Checkpoint 10'])).toBe(false)
    expect(acceptanceCovers(['Checkpoint 10'], ['Checkpoint 1'])).toBe(false)
    expect(acceptanceCovers(['Checkpoint 1', 'Checkpoint 10'], ['Checkpoint 10', 'Checkpoint 1'])).toBe(true)
    expect(acceptanceCovers([], [])).toBe(false)
  })

  it('rejects a string value at the 5b boundary', async () => {
    const featureId = 'TEST-5B-ACCEPT-STRING'
    seed(featureId)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(round(featureId, 1, [1, 7, 10])).rejects.toBeInstanceOf(Phase5bReviewReturn)
    accept('Checkpoint 1, Checkpoint 7, Checkpoint 10')
    await expect(round(featureId, 2, [1, 7, 10])).rejects.toThrow(/HALT_STALL/)
  })

  it('does not let an acceptance of Checkpoint 1 release a recurring Checkpoint 10', async () => {
    const featureId = 'TEST-5B-ACCEPT-PREFIX'
    seed(featureId)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(round(featureId, 1, [10])).rejects.toBeInstanceOf(Phase5bReviewReturn)
    accept(['Checkpoint 1'])
    await expect(round(featureId, 2, [10])).rejects.toThrow(/HALT_STALL[\s\S]*Checkpoint 10/)
  })

  it('archives a used acceptance so it cannot release a later recurring set', async () => {
    const featureId = 'TEST-5B-ACCEPT-ONCE'
    seed(featureId)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(round(featureId, 1, [1, 2])).rejects.toBeInstanceOf(Phase5bReviewReturn)
    accept(['Checkpoint 1', 'Checkpoint 2'])
    await expect(round(featureId, 2, [1, 2])).resolves.toBeUndefined()
    expect(existsSync(join(runDir, 'context', ACCEPT))).toBe(false)
    expect(readdirSync(join(runDir, 'context')).some((f) => /^phase5b_residual_acceptance\.used-\d+\.json$/.test(f))).toBe(true)
    // A later stall on the same set must be asked again.
    await expect(round(featureId, 3, [1, 2])).rejects.toBeInstanceOf(Phase5bReviewReturn)
    await expect(round(featureId, 4, [1, 2])).rejects.toThrow(/HALT_STALL/)
  })
})

describe('phase 5b residual rule', () => {
  it('halts a recurring non-blocking set until the operator accepts it, then publishes residuals', async () => {
    const featureId = 'TEST-5B-RESIDUAL'
    seed(featureId)
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(round(featureId, 1, [1, 2, 7, 10])).rejects.toBeInstanceOf(Phase5bReviewReturn)
    await expect(round(featureId, 2, [1, 2, 7, 10])).rejects.toThrow(/HALT_STALL[\s\S]*phase5b_residual_acceptance\.json/)
    // A partial acceptance is not enough.
    writeFileSync(join(runDir, 'context', 'phase5b_residual_acceptance.json'), JSON.stringify({ accepted_checkpoints: ['Checkpoint 1'] }))
    await expect(round(featureId, 2, [1, 2, 7, 10])).rejects.toThrow(/HALT_STALL/)
    writeFileSync(join(runDir, 'context', 'phase5b_residual_acceptance.json'), JSON.stringify({ accepted_checkpoints: ['Checkpoint 1', 'Checkpoint 2', 'Checkpoint 7', 'Checkpoint 10'] }))
    await expect(round(featureId, 2, [1, 2, 7, 10])).resolves.toBeUndefined()
    expect(log).toHaveBeenCalledWith('PHASE_5B_COMPLETE')
    const { task } = await loadState(featureId, runDir)
    expect(task.phase5b_residual_checkpoints).toEqual(['Checkpoint 1', 'Checkpoint 10', 'Checkpoint 2', 'Checkpoint 7'])
    expect(task.review_transition).toMatchObject({ action: 'advance', nextPhase: 'phase6', reasonCode: 'review_residual' })
  })

  it('halts with a Stall (no publish) when a blocking checkpoint recurs', async () => {
    const featureId = 'TEST-5B-BLOCKING'
    seed(featureId)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(round(featureId, 1, [7, 17])).rejects.toBeInstanceOf(Phase5bReviewReturn)
    await expect(round(featureId, 2, [7, 17])).rejects.toThrow(/HALT_STALL[\s\S]*Checkpoint 17/)
  })

  it('keeps iterating when the failing set shrinks between rounds', async () => {
    const featureId = 'TEST-5B-SHRINK'
    seed(featureId)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(round(featureId, 1, [1, 2, 7])).rejects.toBeInstanceOf(Phase5bReviewReturn)
    await expect(round(featureId, 2, [1, 7])).rejects.toBeInstanceOf(Phase5bReviewReturn)
  })
})

describe('phase 5b outline lock (#964)', () => {
  it('refuses a 5b round whose tree differs from the approved outline and keeps the previous draft', async () => {
    const featureId = 'TEST-5B-LOCK'
    seed(featureId)
    const outline = '# Plan outline\n\n- Sorting\n    - Descending\n'
    writeFileSync(join(runDir, 'plan_outline.md'), outline)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ ...task, plan_outline: { path: join(runDir, 'plan_outline.md'), sha256: createHash('sha256').update(outline).digest('hex') } }))
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(round(featureId, 1, [7])).rejects.toThrow(/PLAN_TREE_LOCKED: phase5b[\s\S]*previous draft is kept/)
    const after = (await loadState(featureId, runDir)).task
    expect(after.current_phase).not.toBe('phase_5b_checkpoint_refactor')
    expect(after.review_transition).toBeUndefined()
  })
})
