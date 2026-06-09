// lib/strategy-test/findingsSync.mjs
import { mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { readFindings, planConsolidation } from './consolidator.mjs'
import { writeTextAtomic, writeJsonAtomic } from './costRecordingCli.mjs'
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

export async function markPromoted(runDir, capturedAts, now = () => new Date().toISOString()) {
  if (!capturedAts || capturedAts.length === 0) return
  const toMark = new Set(capturedAts)
  const all = await readFindings(runDir)
  const updated = all.map((f) => {
    if (f.promoted_at) return f
    if (!toMark.has(f.captured_at)) return f
    return { ...f, promoted_at: now() }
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

function buildSyncReport({ plan, all }) {
  // Candidate = findings NEW this run (unsynced); a re-sync of already-synced
  // findings has no candidates, so it never triggers a false-positive warning.
  const candidate = all
    .filter((f) => typeof f.proposed_destination === 'string' && !f.synced_at)
    .map((f) => f.captured_at)
  const promoted = plan.promotedFindings ?? []
  const skippedFindings = plan.skippedFindings ?? []
  const skippedByReason = {}
  for (const s of skippedFindings) {
    if (!skippedByReason[s.reason]) skippedByReason[s.reason] = []
    skippedByReason[s.reason].push(s.captured_at)
  }
  const promoted_count = promoted.length
  const candidate_count = candidate.length
  const skipped_count = skippedFindings.length
  const warning = (candidate_count > 0 && promoted_count === 0)
    ? `0 of ${candidate_count} candidate findings promoted — check evaluateFinding gates / destinations`
    : undefined
  return { candidate, promoted, skipped_by_reason: skippedByReason, promoted_count, candidate_count, skipped_count, warning }
}

export async function syncFindings({ runDir, repoRoot, now = () => new Date().toISOString() } = {}) {
  const state = await requireActiveRun(runDir)
  const all = await readFindings(runDir)
  const unsynced = all.filter((f) => !f.synced_at)
  const unsyncedAts = unsynced.map((f) => f.captured_at)

  const plan = await planConsolidation({ runDir, repoRoot, runId: state.run_id })
  await applyPlanWrites(plan, repoRoot)
  await markPromoted(runDir, plan.promotedFindings ?? [], now)
  await markSynced(runDir, unsyncedAts, now)

  const report = buildSyncReport({ plan, all })
  await writeJsonAtomic(join(runDir, 'sync_report.json'), report)

  // Derive already_promoted from findings that genuinely have promoted_at after this run
  const afterAll = await readFindings(runDir)
  const alreadyPromotedFindings = afterAll.filter((f) => f.promoted_at)

  const result = {
    ok: true,
    synced: unsyncedAts.length,
    promoted: plan.consolidationReport.promoted,
    skipped: plan.consolidationReport.skipped,
    applied_files: (plan.writes || []).map((w) => w.path),
    already_promoted: alreadyPromotedFindings.map((f) => f.captured_at),
    promoted_count: report.promoted_count,
    candidate_count: report.candidate_count,
    skipped_count: report.skipped_count,
  }
  if (report.warning !== undefined) result.warning = report.warning
  return result
}
