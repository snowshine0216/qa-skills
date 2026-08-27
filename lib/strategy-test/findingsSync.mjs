// lib/strategy-test/findingsSync.mjs
import { mkdir, readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { readFindings, planConsolidation } from './consolidator.mjs'
import {
  EMPTY_STALE_REVIEW,
  STALE_REVIEW_FILE,
  buildStaleReviewArtifact,
  buildWarning,
  staleCounts,
} from './staleReport.mjs'
import { writeTextAtomic, writeJsonAtomic } from './costRecordingCli.mjs'
import { stageFile, stageDeletion } from './gitStaging.mjs'
import { readRunState, STATUSES } from './runStateStore.mjs'
import { backfillFindingIds } from './findingBackfill.mjs'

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

// Reads findings, stamps finding_id on any record lacking one via backfillFindingIds,
// and atomically persists the file only if something changed. Returns the (possibly
// updated) records so callers can use them without a second read.
async function ensureBackfilledFindingIds(runDir, runId) {
  const all = await readFindings(runDir)
  const backfilled = backfillFindingIds(all, { runId })
  const changed = backfilled.some((r, i) => r.finding_id !== all[i]?.finding_id)
  if (changed) {
    const lines = backfilled.map((f) => JSON.stringify(f)).join('\n') + '\n'
    await writeTextAtomic(join(runDir, 'findings.jsonl'), lines)
  }
  return backfilled
}

export async function listUnsyncedFindings(runDir) {
  const all = await readFindings(runDir)
  return all.filter((f) => !f.synced_at)
}

export async function markSynced(runDir, findingIds, now = () => new Date().toISOString()) {
  if (!findingIds || findingIds.length === 0) return
  // Belt-and-suspenders: filter null/undefined ids so a partially-backfilled caller
  // can never make Set{undefined} match every unstamped record.
  const toMark = new Set((findingIds).filter((id) => id != null))
  if (toMark.size === 0) return
  const all = await readFindings(runDir)
  const updated = all.map((f) => {
    if (f.synced_at) return f
    if (f.finding_id == null || !toMark.has(f.finding_id)) return f
    return { ...f, synced_at: now() }
  })
  const lines = updated.map((f) => JSON.stringify(f)).join('\n') + '\n'
  await writeTextAtomic(join(runDir, 'findings.jsonl'), lines)
}

export async function markPromoted(runDir, findingIds, now = () => new Date().toISOString()) {
  if (!findingIds || findingIds.length === 0) return
  // Belt-and-suspenders: filter null/undefined ids so a partially-backfilled caller
  // can never make Set{undefined} match every unstamped record.
  const toMark = new Set((findingIds).filter((id) => id != null))
  if (toMark.size === 0) return
  const all = await readFindings(runDir)
  const updated = all.map((f) => {
    if (f.promoted_at) return f
    if (f.finding_id == null || !toMark.has(f.finding_id)) return f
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

function mergeForcePromoted(previous, current) {
  const byIdentity = new Map()
  for (const entry of [...previous, ...current])
    byIdentity.set(`${entry.finding_id}\0${entry.class}\0${entry.destination}`, entry)
  return [...byIdentity.values()]
}

async function previousForcePromoted(runDir, readSyncReport) {
  try {
    const report = JSON.parse(await readSyncReport(join(runDir, 'sync_report.json'), 'utf8'))
    return Array.isArray(report.force_promoted) ? report.force_promoted : []
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

function buildSyncReport({ plan, all, previousForcePromotions = [] }) {
  // Candidate = findings NEW this run (unsynced); a re-sync of already-synced
  // findings has no candidates, so it never triggers a false-positive warning.
  const candidate = all
    .filter((f) => typeof f.proposed_destination === 'string' && !f.synced_at)
    .map((f) => f.finding_id)
  const promoted = plan.promotedFindings ?? []
  const skippedFindings = plan.skippedFindings ?? []
  const skippedByReason = {}
  for (const s of skippedFindings) {
    if (!skippedByReason[s.reason]) skippedByReason[s.reason] = []
    skippedByReason[s.reason].push(s.finding_id)
  }
  const promoted_count = promoted.length
  const candidate_count = candidate.length
  const skipped_count = skippedFindings.length
  const staleReview = plan.staleReview ?? EMPTY_STALE_REVIEW
  const stale = staleCounts(staleReview)
  const warning = buildWarning({
    candidateCount: candidate_count,
    promotedCount: promoted_count,
    invalidStaleCount: stale.invalid_stale_corrections,
    // the WHY decides what the warning may truthfully claim was suppressed
    invalidStaleReasons: staleReview.invalidCorrections.map((c) => c.reason),
  })
  return {
    candidate, promoted, skipped_by_reason: skippedByReason,
    force_promoted: mergeForcePromoted(previousForcePromotions, plan.forcePromoted ?? []),
    promoted_count, candidate_count, skipped_count, ...stale, warning,
  }
}

export async function syncFindings({
  runDir,
  repoRoot,
  now = () => new Date().toISOString(),
  readSyncReport = readFile,
} = {}) {
  const state = await requireActiveRun(runDir)
  // Back-fill finding_id on any pre-existing records that lack one before any
  // identity-keyed operation (spec §C2). planConsolidation re-reads the persisted
  // file, so promotedFindings will carry real ids after this point.
  await ensureBackfilledFindingIds(runDir, state.run_id)
  const all = await readFindings(runDir)
  const unsynced = all.filter((f) => !f.synced_at)
  const unsyncedIds = unsynced.map((f) => f.finding_id)

  const plan = await planConsolidation({ runDir, repoRoot, runId: state.run_id })
  const previousForcePromotions = await previousForcePromoted(runDir, readSyncReport)
  await applyPlanWrites(plan, repoRoot)

  const report = buildSyncReport({ plan, all, previousForcePromotions })
  await writeJsonAtomic(join(runDir, 'sync_report.json'), report)

  await markPromoted(runDir, plan.promotedFindings ?? [], now)
  await markSynced(runDir, unsyncedIds, now)

  // Back-compat: a run that recorded no stale correction gets no review artifact at all,
  // so an existing run dir looks exactly as it did before this file existed. An empty
  // artifact would be indistinguishable from "the resolver never ran".
  const staleReview = plan.staleReview ?? EMPTY_STALE_REVIEW
  if (staleReview.corrections.length + staleReview.invalidCorrections.length > 0) {
    await writeJsonAtomic(join(runDir, STALE_REVIEW_FILE), buildStaleReviewArtifact(staleReview))
  }

  // Derive already_promoted from findings that genuinely have promoted_at after this run
  const afterAll = await readFindings(runDir)
  const alreadyPromotedFindings = afterAll.filter((f) => f.promoted_at)

  const result = {
    ok: true,
    synced: unsyncedIds.length,
    promoted: plan.consolidationReport.promoted,
    skipped: plan.consolidationReport.skipped,
    applied_files: (plan.writes || []).map((w) => w.path),
    already_promoted: alreadyPromotedFindings.map((f) => f.finding_id),
    promoted_count: report.promoted_count,
    candidate_count: report.candidate_count,
    skipped_count: report.skipped_count,
    skipped_by_reason: report.skipped_by_reason,
    force_promoted: report.force_promoted,
    stale_corrections: report.stale_corrections,
    suppressed_by_stale: report.suppressed_by_stale,
    invalid_stale_corrections: report.invalid_stale_corrections,
  }
  if (report.warning !== undefined) result.warning = report.warning
  return result
}
