// skills/fix-tracker/scripts/lib/model.mjs

export const COLUMNS = Object.freeze({
  SOURCE_FIXED: 'source_fixed',
  PROPAGATING: 'propagating',
  BUILDING: 'building',
  BUILT: 'built',
  STALLED: 'stalled',
  UNSUPPORTED_ROUTE: 'unsupported_route',
})

export const STALL = Object.freeze({ NEEDS_PUSH: 'needs-push', BROKEN: 'broken' })

const FAILED = new Set(['FAILURE', 'ABORTED', 'UNSTABLE'])

// Pure: hours between two ISO timestamps
function hoursSince(iso, now) {
  return (Date.parse(now) - Date.parse(iso)) / 3600_000
}

// Pure: first unmerged hop (the thing we wait on)
function firstUnmerged(hops) {
  return hops.find((h) => !h.merged) ?? null
}

// Pure: last merged hop
function lastMerged(hops) {
  return [...hops].reverse().find((h) => h.merged) ?? null
}

// Pure: classify a fix into a board column + stall reason + waiting_on
export function classifyFix(fix, now, thresholds) {
  if (fix.unsupported_route) return { column: COLUMNS.UNSUPPORTED_ROUTE, stall_reason: null, waiting_on: fix.unsupported_route.repository }
  const { hops, terminal } = fix
  const targets = terminal.targets ?? null
  if (targets) return classifyTargets({ hops, terminal, targets, now, thresholds })
  const war = terminal.war?.result ?? null
  const image = terminal.image?.result ?? null

  if (war === 'SUCCESS' && image === 'SUCCESS' && hops.every((h) => h.merged)) {
    return { column: COLUMNS.BUILT, stall_reason: null, waiting_on: null }
  }
  if (FAILED.has(war) || FAILED.has(image)) {
    return { column: COLUMNS.STALLED, stall_reason: STALL.BROKEN, waiting_on: 'web-dossier' }
  }

  const pending = firstUnmerged(hops)
  const lastDone = lastMerged(hops)

  // Automated hop stalled: report-editor merged, web-dossier auto-bump unmerged past threshold
  if (pending && pending.kind === 'automated' && lastDone
      && hoursSince(lastDone.merged_at, now) > thresholds.autoStallHours) {
    return { column: COLUMNS.STALLED, stall_reason: STALL.BROKEN, waiting_on: pending.repo }
  }
  // Human hop stalled: parked at an unmerged human hop past threshold
  if (pending && pending.kind === 'human' && lastDone
      && hoursSince(lastDone.merged_at, now) > thresholds.stallHours) {
    return { column: COLUMNS.STALLED, stall_reason: STALL.NEEDS_PUSH, waiting_on: pending.repo }
  }

  if (!pending) {
    // All hops merged; build not yet SUCCESS on both. B6 (spec §5.4/§6.1): a build
    // that never shows up (correlation window miss, or Jenkins never picked it up)
    // must not sit in "Building" forever — past autoStallHours since the
    // web-dossier bump, escalate to stalled/broken, distinct from within-threshold
    // in-flight building. war and x86 image correlate as two independent Jenkins
    // jobs, so escalate when EITHER half is still missing (asymmetric stall), not
    // only when both are (both-SUCCESS is BUILT above; any FAILED is BROKEN above).
    if (terminal.seen && (war === null || image === null) && terminal.since
        && hoursSince(terminal.since, now) > thresholds.autoStallHours) {
      return { column: COLUMNS.STALLED, stall_reason: STALL.BROKEN, waiting_on: 'web-dossier' }
    }
    return { column: COLUMNS.BUILDING, stall_reason: null, waiting_on: 'web-dossier' }
  }
  if (pending.kind === 'automated') {
    return { column: COLUMNS.PROPAGATING, stall_reason: null, waiting_on: pending.repo }
  }
  return { column: COLUMNS.SOURCE_FIXED, stall_reason: null, waiting_on: pending.repo }
}

function classifyTargets({ hops, terminal, targets, now, thresholds }) {
  const required = targets.filter((target) => target.required)
  const hasSuccess = (target) => target.matches?.some((match) => match.result === 'SUCCESS')
  const hasFailure = (target) => target.matches?.some((match) => FAILED.has(match.result))
  if (required.length > 0 && required.every(hasSuccess) && hops.every((hop) => hop.merged)) {
    return { column: COLUMNS.BUILT, stall_reason: null, waiting_on: null }
  }
  if (required.some(hasFailure)) return { column: COLUMNS.STALLED, stall_reason: STALL.BROKEN, waiting_on: required.find(hasFailure)?.id ?? null }
  const pending = firstUnmerged(hops)
  const lastDone = lastMerged(hops)
  if (pending && pending.kind === 'automated' && lastDone && hoursSince(lastDone.merged_at, now) > thresholds.autoStallHours) return { column: COLUMNS.STALLED, stall_reason: STALL.BROKEN, waiting_on: pending.repo }
  if (pending && pending.kind === 'human' && lastDone && hoursSince(lastDone.merged_at, now) > thresholds.stallHours) return { column: COLUMNS.STALLED, stall_reason: STALL.NEEDS_PUSH, waiting_on: pending.repo }
  if (!pending) {
    if (terminal.seen && required.some((target) => !hasSuccess(target)) && terminal.since && hoursSince(terminal.since, now) > thresholds.autoStallHours) return { column: COLUMNS.STALLED, stall_reason: STALL.BROKEN, waiting_on: required.find((target) => !hasSuccess(target))?.id ?? null }
    return { column: COLUMNS.BUILDING, stall_reason: null, waiting_on: required.find((target) => !hasSuccess(target))?.id ?? null }
  }
  return { column: pending.kind === 'automated' ? COLUMNS.PROPAGATING : COLUMNS.SOURCE_FIXED, stall_reason: null, waiting_on: pending.repo }
}
