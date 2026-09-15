import { historicalTime } from './applicability.mjs'
import { occurredAt } from './executionOrder.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])

export function extractSourceTextReleaseLabel(value) {
  if (value == null) return null
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  const target = /Target Release\s*\|\s*(\d{2}\.\d{2})/i.exec(text)
  if (target) return target[1]
  const token = /\b(\d{2}\.\d{2})\b/.exec(text)
  return token ? token[1] : null
}

function plannerSourceId(candidate) {
  const origin = candidate.identity?.origin ?? ''
  const match = /^local:feature:(.+)$/.exec(origin)
  return match?.[1] ?? candidate.sourceRoot ?? null
}

function releaseLabelOf(row) {
  return extractSourceTextReleaseLabel(row.evidence)
    ?? extractSourceTextReleaseLabel(row.notes)
    ?? row.releaseLabel
    ?? row.product?.version
    ?? null
}

export function laterPlannerEvidence({ candidates = [], cutoffAt } = {}) {
  const cutoff = Date.parse(cutoffAt)
  return listed(candidates).flatMap((candidate) => {
    const availableAt = historicalTime(candidate)
    const time = Date.parse(availableAt ?? '')
    if (!Number.isFinite(time) || !Number.isFinite(cutoff) || time <= cutoff) return []
    return [{
      id: candidate.identity.id,
      identity: candidate.identity,
      product: { version: extractSourceTextReleaseLabel(candidate.text) },
      finishedAt: availableAt,
      sourceId: plannerSourceId(candidate),
      reason: 'postdates-cutoff',
      kind: 'planner-plan',
    }]
  })
}

export function projectLaterEvidence(rows = [], { sourceId } = {}) {
  return listed(rows).map((row) => ({
    ...row,
    id: row.id ?? row.identity?.id ?? null,
    product: {
      ...(row.product && typeof row.product === 'object' ? row.product : {}),
      version: releaseLabelOf(row),
    },
    finishedAt: row.finishedAt ?? occurredAt(row),
    sourceId: row.sourceId ?? sourceId ?? row.featureKey ?? null,
    reason: row.reason ?? 'postdates-cutoff',
  }))
}
