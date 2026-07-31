import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  syncTaskDraftState,
  updateLatestDraftMetadata,
} from '../../lib/workflowState/draftDiscovery.mjs'

describe('updateLatestDraftMetadata — reconciled round lineage', () => {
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
