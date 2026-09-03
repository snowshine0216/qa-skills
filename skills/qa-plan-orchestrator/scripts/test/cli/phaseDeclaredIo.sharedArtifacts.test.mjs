// Stage 4 / check 4.1: the run-dir artifacts more than one phase reads are
// declared by every phase that reads them, not only by the phase that wrote them.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { declaredPhaseIo } from '../../lib/cli/phaseDeclaredIo.mjs'
import { SHARED_ARTIFACT_READS } from '../../lib/cli/sharedArtifactInputs.mjs'
import { PHASE_TO_GATE } from '../../lib/workflowState/phasePipeline.mjs'

const FEATURE = 'BCIN-8194'
const RUN_DIR = '/runs/BCIN-8194/r1'
const SPINE = join(RUN_DIR, 'coverage_spine.json')

const io = (phaseId, task = {}) => declaredPhaseIo(phaseId, FEATURE, RUN_DIR, task)
const ins = (phaseId, task) => io(phaseId, task).filter((row) => row.direction === 'in')
const inPaths = (phaseId, task) => ins(phaseId, task).map((row) => row.path)
const inRow = (phaseId, path, task) => ins(phaseId, task).find((row) => row.path === path)

const SPINE_READERS = ['phase_clarification', 'phase3', 'phase4a', 'phase4b', 'phase4c', 'phase5a', 'phase6', 'phase7']

describe('coverage_spine.json is declared by every phase that reads it', () => {
  for (const phaseId of SPINE_READERS) {
    it(`${phaseId} declares the spine as an input`, () => {
      expect(inPaths(phaseId)).toContain(SPINE)
    })
  }

  it('check 4.1 — at least 8 pipeline phases touch the spine, not 1', () => {
    const touching = Object.keys(PHASE_TO_GATE)
      .filter((phaseId) => io(phaseId).some((row) => row.path === SPINE))
    expect(touching.length).toBeGreaterThanOrEqual(8)
  })

  it('declares it as an optional read — every reader degrades to an empty spine', () => {
    for (const phaseId of SPINE_READERS) {
      expect(inRow(phaseId, SPINE)?.declared).toBe(false)
    }
  })

  it('does not downgrade the phase2_5 row it already had', () => {
    expect(inRow('phase2_5', SPINE)?.declared).toBe(false)
    expect(io('phase2_5').filter((row) => row.path === SPINE && row.direction === 'in')).toHaveLength(1)
  })
})

describe('xf_audit.json and objects_to_create.json get the same treatment', () => {
  const auditPath = join(RUN_DIR, 'xf_audit.json')
  const objectsPath = join(RUN_DIR, 'objects_to_create.json')

  it('phase4_5 declares the prior audit it reads before dispatching', () => {
    expect(inPaths('phase4_5')).toContain(auditPath)
    expect(inRow('phase4_5', auditPath)?.declared).toBe(false)
  })

  it('phase5b declares the audit its reconciliation reads', () => {
    expect(inPaths('phase5b')).toContain(auditPath)
    expect(inRow('phase5b', auditPath)?.declared).toBe(false)
  })

  it('phase7 declares the objects manifest it reads back', () => {
    expect(inPaths('phase7')).toContain(objectsPath)
    expect(inRow('phase7', objectsPath)?.declared).toBe(false)
  })

  it('declares neither file on a phase that never reads it', () => {
    expect(inPaths('phase3')).not.toContain(auditPath)
    expect(inPaths('phase3')).not.toContain(objectsPath)
  })
})

describe('the shared table stays inside the contract the rest of the module keeps', () => {
  it('declares every entry under the run dir, never a bare basename', () => {
    for (const phaseId of Object.keys(SHARED_ARTIFACT_READS)) {
      for (const row of ins(phaseId)) expect(row.path.startsWith(RUN_DIR)).toBe(true)
    }
  })

  it('declares no path twice on any phase', () => {
    for (const phaseId of Object.keys(PHASE_TO_GATE)) {
      const paths = inPaths(phaseId, { latest_draft_path: 'drafts/qa_plan_phase6_r1.md' })
      expect(new Set(paths).size).toBe(paths.length)
    }
  })

  it('names only phases the pipeline dispatches', () => {
    for (const phaseId of Object.keys(SHARED_ARTIFACT_READS)) {
      expect(Object.keys(PHASE_TO_GATE)).toContain(phaseId)
    }
  })

  it('leaves the state files and prerequisites of every phase intact', () => {
    for (const phaseId of Object.keys(SHARED_ARTIFACT_READS)) {
      expect(inPaths(phaseId)).toEqual(expect.arrayContaining([
        join(RUN_DIR, 'task.json'), join(RUN_DIR, 'run.json'),
      ]))
    }
  })
})
