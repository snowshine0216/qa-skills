import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  syncTaskDraftState,
  updateLatestDraftMetadata,
} from '../../lib/workflowState/draftDiscovery.mjs'

describe('updateLatestDraftMetadata — reconciled round lineage', () => {
  it('stamps phase4b_round for a real 4b draft', () => {
    const task = { phase4b_round: 0 }
    updateLatestDraftMetadata(task, 'drafts/qa_plan_phase4b_r1.md', 'phase4b')
    expect(task).toMatchObject({
      latest_draft_path: 'drafts/qa_plan_phase4b_r1.md',
      latest_draft_phase: 'phase4b',
      phase4b_round: 1,
    })
  })

  it('does not stamp round when stampRound is false', () => {
    const task = { phase4b_round: 0 }
    updateLatestDraftMetadata(
      task,
      'drafts/qa_plan_phase4b_r1.md',
      'phase4b',
      { stampRound: false },
    )
    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase4b_r1.md')
    expect(task.latest_draft_phase).toBe('phase4b')
    expect(task.phase4b_round).toBe(0)
  })

  it('recognizes a refactor-only repair as its reviewer round', () => {
    const task = { phase5b_round: 0 }
    const repaired = 'drafts/qa_plan_phase5b_r2_repair_a1.md'

    updateLatestDraftMetadata(task, repaired, 'phase5b')

    expect(task).toMatchObject({
      latest_draft_path: repaired,
      latest_draft_phase: 'phase5b',
      phase5b_round: 2,
    })
  })

  it('recovers the newest refactor-only repair instead of downgrading to the base draft', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'draft-repair-lineage-'))
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await mkdir(join(runDir, 'eval'), { recursive: true })
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# base')
    const repaired = join(runDir, 'drafts', 'qa_plan_phase5b_r2_repair_a1.md')
    await writeFile(repaired, '# repaired')
    await writeFile(join(runDir, 'eval', 'phase5b_refactor_repairs_r2.json'), JSON.stringify({
      phase_id: 'phase5b', round: 2, status: 'completed', output_draft_path: repaired,
      attempts: [{ attempt: 1, status: 'passed', output_draft_path: repaired }],
    }))
    const task = {
      latest_draft_path: 'drafts/qa_plan_phase5b_r1.md',
      latest_draft_phase: 'phase5b',
      phase5b_disk_round: 1,
    }

    await syncTaskDraftState(task, runDir)

    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase5b_r2_repair_a1.md')
    expect(task.phase5b_disk_round).toBe(2)
    expect(task.phase5b_round).toBe(2)
    await rm(runDir, { recursive: true, force: true })
  })

  let runDir

  afterEach(async () => {
    if (runDir) await rm(runDir, { recursive: true, force: true })
    runDir = undefined
  })

  it('advances Phase 5b round metadata for a reconciled sibling draft', () => {
    const task = {
      latest_draft_path: '/run/drafts/qa_plan_phase5a_r1.md',
      latest_draft_phase: 'phase5a',
      phase5b_round: 0,
    }

    updateLatestDraftMetadata(
      task,
      '/run/drafts/qa_plan_phase5b_r2_reconciled.md',
      'phase5b'
    )

    expect(task.latest_draft_path).toBe('/run/drafts/qa_plan_phase5b_r2_reconciled.md')
    expect(task.latest_draft_phase).toBe('phase5b')
    expect(task.phase5b_round).toBe(2)
  })

  it('prefers the reconciled sibling during disk-state recovery', async () => {
    runDir = await mkdtemp(join(tmpdir(), 'reconciled-draft-discovery-'))
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5b_r2.md'), '# base\n', 'utf8')
    await writeFile(
      join(runDir, 'drafts', 'qa_plan_phase5b_r2_reconciled.md'),
      '# reconciled\n',
      'utf8'
    )
    await writeFile(
      join(runDir, 'drafts', 'qa_plan_phase5b_r2_reconciled.md.accepted.json'),
      '{"status":"complete"}\n',
      'utf8'
    )
    const task = { latest_draft_path: '', latest_draft_phase: '', phase5b_disk_round: 0 }

    await syncTaskDraftState(task, runDir)

    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase5b_r2_reconciled.md')
    expect(task.latest_draft_phase).toBe('phase5b')
    expect(task.phase5b_disk_round).toBe(2)
  })

  it('promotes a same-round canonical task path to its reconciled sibling', async () => {
    runDir = await mkdtemp(join(tmpdir(), 'reconciled-draft-discovery-'))
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5b_r2.md'), '# base\n', 'utf8')
    await writeFile(
      join(runDir, 'drafts', 'qa_plan_phase5b_r2_reconciled.md'),
      '# reconciled\n',
      'utf8'
    )
    await writeFile(
      join(runDir, 'drafts', 'qa_plan_phase5b_r2_reconciled.md.accepted.json'),
      '{"status":"complete"}\n',
      'utf8'
    )
    const task = {
      latest_draft_path: 'drafts/qa_plan_phase5b_r2.md',
      latest_draft_phase: 'phase5b',
      phase5b_disk_round: 2,
    }

    await syncTaskDraftState(task, runDir)

    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase5b_r2_reconciled.md')
  })

  it('does not promote an orphaned reconciled sibling without a completion marker', async () => {
    runDir = await mkdtemp(join(tmpdir(), 'reconciled-draft-discovery-'))
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5b_r2.md'), '# accepted base\n', 'utf8')
    await writeFile(
      join(runDir, 'drafts', 'qa_plan_phase5b_r2_reconciled.md'),
      '# orphaned partial transaction\n',
      'utf8'
    )
    const task = {
      latest_draft_path: 'drafts/qa_plan_phase5b_r2.md',
      latest_draft_phase: 'phase5b',
      phase5b_disk_round: 2,
    }

    await syncTaskDraftState(task, runDir)

    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase5b_r2.md')
  })
})
