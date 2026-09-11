// skills/qa-browser-test/scripts/lib/pipeline/knowledgePromotionSummary.mjs
// Run-wide promotion projection for knowledge_save. sync_report.json is the
// latest-sync delta; cumulative counts and already-promoted ids come from
// findings.jsonl so a later sync of 1 cannot be read as the run total.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readFindings } from '../../../../../lib/strategy-test/consolidator.mjs'
import { distinctPromotedFindingIds } from '../../../../../lib/strategy-test/findingsSyncReport.mjs'

const isReasonMap = (value) => value !== null
  && typeof value === 'object'
  && !Array.isArray(value)
  && Object.values(value).every(Array.isArray)

function requirePromotionReport(report) {
  if (!Number.isInteger(report?.promoted_count)
      || !Number.isInteger(report?.skipped_count)
      || !isReasonMap(report?.skipped_by_reason)
      || !Array.isArray(report?.force_promoted)) {
    throw new Error('sync_report.json has an invalid promotion summary')
  }
  return report
}

function filterSkippedByReason(skippedByReason, excludeIds) {
  const next = {}
  for (const [reason, ids] of Object.entries(skippedByReason)) {
    const filtered = ids.filter((id) => !excludeIds.has(id))
    if (filtered.length > 0) next[reason] = filtered
  }
  return next
}

export function unavailablePromotionSummary(error) {
  const unavailableReason = error?.code === 'ENOENT'
    ? 'sync_report.json is missing'
    : 'sync_report.json is unreadable'
  return {
    available: false,
    unavailable_reason: unavailableReason,
    promoted_count: null,
    latest_sync_promoted_count: null,
    cumulative_promoted_count: null,
    skipped_count: null,
    skipped_by_reason: {},
    already_promoted: [],
    force_promoted: [],
  }
}

export function projectPromotionSummary(report, findings) {
  const valid = requirePromotionReport(report)
  const alreadyPromoted = [...distinctPromotedFindingIds(findings)]
  const alreadySet = new Set(alreadyPromoted)
  const thisCall = new Set(Array.isArray(valid.promoted) ? valid.promoted : [])
  const skipped_by_reason = filterSkippedByReason(valid.skipped_by_reason, alreadySet)
  const latest = Number.isInteger(valid.latest_sync_promoted_count)
    ? valid.latest_sync_promoted_count
    : valid.promoted_count
  return {
    promoted_count: latest,
    latest_sync_promoted_count: latest,
    cumulative_promoted_count: alreadyPromoted.length,
    skipped_count: Object.values(skipped_by_reason).reduce((n, ids) => n + ids.length, 0),
    skipped_by_reason,
    already_promoted: alreadyPromoted.filter((id) => !thisCall.has(id)),
    force_promoted: valid.force_promoted,
  }
}

export async function readPromotionSummary(strategyTestRunDir) {
  try {
    const raw = await readFile(join(strategyTestRunDir, 'sync_report.json'), 'utf8')
    const report = JSON.parse(raw)
    let findings = []
    try { findings = await readFindings(strategyTestRunDir) } catch { findings = [] }
    return projectPromotionSummary(report, findings)
  } catch (error) {
    return unavailablePromotionSummary(error)
  }
}
