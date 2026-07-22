// Item 003 fix round 3, finding 1 (pr-review latent bug): phase4c was wired into
// PHASE_ORDER/PHASE_TO_GATE but MISSING from the three round-tracked-phase registries —
// workflowState.mjs ROUND_TRACKED_PHASES (drives *_disk_round bookkeeping),
// workflowState.mjs DRAFT_DISCOVERY_ORDER (lost-task.json disaster recovery), and
// phaseLifecycle.mjs ROUND_TRACKED (cost-tracker attempt numbering). Effects: disaster
// recovery silently fell back to the PRE-compress phase4a candidate draft when the run died
// right after 4c, and phase4c's cost-tracker attempt number was pinned at 1 across rounds.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { syncTaskDraftState } from '../../lib/workflowState/draftDiscovery.mjs'
import { defaultTask } from '../../lib/workflowState/workflowStateDefaults.mjs'
import { resolveLifecycleAttempt, decidePhaseLifecycle } from '../../lib/workflowState/phaseLifecycle.mjs'

function makeTempRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'phase4c-registries-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  mkdirSync(join(dir, 'context'), { recursive: true })
  return dir
}

function writeDraftFile(runDir, phaseId, round) {
  const name = `qa_plan_${phaseId}_r${round}.md`
  writeFileSync(join(runDir, 'drafts', name), `# Draft ${phaseId} r${round}`)
  return join('drafts', name)
}

describe('lost-task.json disaster recovery reconstructs phase4c state (finding 1)', () => {
  let runDir
  beforeEach(() => { runDir = makeTempRunDir() })
  afterEach(() => { try { rmSync(runDir, { recursive: true, force: true }) } catch { /* ignore */ } })

  it('recovers the phase4c compressed draft as latest, NOT the pre-compress phase4a candidate', async () => {
    // The run died right after phase4c: both drafts on disk, task.json lost its draft pointers.
    writeDraftFile(runDir, 'phase4a', 1)
    writeDraftFile(runDir, 'phase4c', 1)
    const task = { ...defaultTask('FEAT-4C', 'run-1'), latest_draft_path: null, latest_draft_phase: null }
    await syncTaskDraftState(task, runDir)
    expect(task.latest_draft_phase).toBe('phase4c')
    expect(task.latest_draft_path).toBe(join('drafts', 'qa_plan_phase4c_r1.md'))
  })

  it('maintains phase4c_disk_round bookkeeping like every other round-tracked phase', async () => {
    writeDraftFile(runDir, 'phase4c', 2)
    const task = { ...defaultTask('FEAT-4C', 'run-1') }
    await syncTaskDraftState(task, runDir)
    expect(task.phase4c_disk_round).toBe(2)
  })

  it('a LATER pipeline phase (phase4b) still wins discovery over phase4c', async () => {
    writeDraftFile(runDir, 'phase4a', 1)
    writeDraftFile(runDir, 'phase4c', 1)
    writeDraftFile(runDir, 'phase4b', 1)
    const task = { ...defaultTask('FEAT-4C', 'run-1'), latest_draft_path: null, latest_draft_phase: null }
    await syncTaskDraftState(task, runDir)
    expect(task.latest_draft_phase).toBe('phase4b')
  })
})

describe('cost-tracker attempt numbering increments across phase4c rounds (finding 1)', () => {
  it('resolveLifecycleAttempt is round-tracked for phase4c, not pinned at 1', () => {
    expect(resolveLifecycleAttempt({ phaseId: 'phase4c', task: { phase4c_round: 2 }, openAttempt: null })).toBe(3)
    expect(resolveLifecycleAttempt({ phaseId: 'phase4c', task: {}, openAttempt: null })).toBe(1)
  })

  it('decidePhaseLifecycle opens phase4c with the round-derived attempt number', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase4c',
      task: { current_phase: 'phase_4a_subcategory_draft', phase4c_round: 1 },
      openAttempt: null,
    })).toEqual({ action: 'open', attempt: 2 })
  })
})
