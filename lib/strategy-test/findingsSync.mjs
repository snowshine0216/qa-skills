// lib/strategy-test/findingsSync.mjs
import { mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { readFindings, planConsolidation } from './consolidator.mjs'
import { writeTextAtomic } from './costRecordingCli.mjs'
import { stageFile, stageDeletion } from './gitStaging.mjs'
import { readRunState, STATUSES } from './runStateStore.mjs'

async function requireActiveRun(runDir) {
  const info = await readRunState(runDir)
  if (!info.ok) {
    const err = new Error(info.code)
    err.code = info.code
    throw err
  }
  const { status } = info.state
  if (status === STATUSES.FINALIZED || status === STATUSES.FINALIZED_WITH_CONFLICTS) {
    const err = new Error(`run is ${status}`)
    err.code = 'RUN_ALREADY_FINALIZED'
    throw err
  }
  if (status === STATUSES.FINALIZE_FAILED) {
    const err = new Error('run is finalize_failed')
    err.code = 'RUN_FINALIZE_FAILED'
    throw err
  }
  return info.state
}

export async function listUnsyncedFindings(runDir) {
  const all = await readFindings(runDir)
  return all.filter((f) => !f.synced_at)
}

export async function markSynced(runDir, capturedAts, now = () => new Date().toISOString()) {
  if (!capturedAts || capturedAts.length === 0) return
  const toMark = new Set(capturedAts)
  const all = await readFindings(runDir)
  const updated = all.map((f) => {
    if (f.synced_at) return f
    if (!toMark.has(f.captured_at)) return f
    return { ...f, synced_at: now() }
  })
  const lines = updated.map((f) => JSON.stringify(f)).join('\n') + '\n'
  await writeTextAtomic(join(runDir, 'findings.jsonl'), lines)
}

async function applyPlanWrites(plan, repoRoot) {
  for (const write of plan.writes) {
    const absPath = join(repoRoot, write.path)
    await mkdir(dirname(absPath), { recursive: true })
    await writeTextAtomic(absPath, write.content)
    await stageFile({ cwd: repoRoot, path: write.path })
  }
  for (const del of plan.deletions) {
    try {
      await stageDeletion({ cwd: repoRoot, path: del })
    } catch (error) {
      if (!error.stderr?.includes('did not match')) throw error
    }
  }
}

export async function syncFindings({ runDir, repoRoot, now = () => new Date().toISOString() } = {}) {
  const state = await requireActiveRun(runDir)
  const all = await readFindings(runDir)
  const alreadySynced = all.filter((f) => f.synced_at)
  const unsynced = all.filter((f) => !f.synced_at)
  const unsyncedAts = unsynced.map((f) => f.captured_at)

  const plan = await planConsolidation({ runDir, repoRoot, runId: state.run_id })
  await applyPlanWrites(plan, repoRoot)
  await markSynced(runDir, unsyncedAts, now)

  return {
    ok: true,
    synced: unsyncedAts.length,
    promoted: plan.consolidationReport.promoted,
    skipped: plan.consolidationReport.skipped,
    applied_files: (plan.writes || []).map((w) => w.path),
    already_promoted: alreadySynced.map((f) => f.path ?? f.captured_at),
  }
}
