// Task 6 Step 3 (split from executionContractBuilder.mjs purely for the
// 200-line module limit): feedback probes, id migrations, and deferred-coverage
// normalization for the qa_execution_contract.json sidecar. Pure — no I/O.
import { semanticIdFor } from '../risk/semanticId.mjs'
import { PROBE_EVIDENCE_ALLOWLIST, PROBE_TARGETS } from './executionContractSchema.mjs'

const trimmed = (value) => String(value ?? '').trim()

export const DEFAULT_PROBE_EVIDENCE = Object.freeze(['surface', 'route', 'status', 'result_ref'])
const EVIDENCE_FIELD_ALIASES = Object.freeze({
  result_status: 'status',
  relative_result_ref: 'result_ref',
})

// Sanitization: keep only allowlisted entries, in canonical allowlist order;
// an empty (or fully-rejected) request falls back to the safe default.
const sanitizeList = (requested, allowlist, fallback) => {
  const normalized = Array.isArray(requested)
    ? requested.map((entry) => EVIDENCE_FIELD_ALIASES[entry] ?? entry)
    : []
  const kept = allowlist.filter((entry) => normalized.includes(entry))
  return kept.length > 0 ? kept : [...fallback]
}

// Typed capture instructions ONLY: fixture + capability + allowlisted evidence
// fields + targets. No inferred facts — execution fills them in, Phase 7 never
// claims run confirmation. Deterministic: sorted by fixture name.
export function buildProbes(fixtures) {
  return fixtures
    .filter((f) => f && trimmed(f.name) !== '' && f.feasibility?.status !== 'verified')
    .sort((a, b) => trimmed(a.name).localeCompare(trimmed(b.name)))
    .map((f, i) => {
      const capability = trimmed(f.capability) || 'author-fixture'
      const targets = sanitizeList(f.targets, PROBE_TARGETS, PROBE_TARGETS)
      return {
        probe_id: semanticIdFor('probe', { fixture: f.name, capability, targets }),
        display_id: `FB-${i + 1}`,
        fixture: trimmed(f.name),
        capability,
        evidence_required: sanitizeList(f.evidence_request, PROBE_EVIDENCE_ALLOWLIST, DEFAULT_PROBE_EVIDENCE),
        targets,
      }
    })
}

const titleKey = (titles) => JSON.stringify([...(titles ?? [])].sort())

// Real semantic change mints a NEW id plus a migration row (matched by the
// campaign's scenario lineage / the check's verbatim action); a pure reorder
// mints nothing.
export function buildIdMigrations(previous, campaigns) {
  if (!previous || !Array.isArray(previous.campaigns)) return []
  const prevByTitles = new Map(previous.campaigns.map((c) => [titleKey(c.scenario_titles), c]))
  const rows = campaigns.flatMap((campaign) => {
    const prev = prevByTitles.get(titleKey(campaign.scenario_titles))
    if (!prev) return []
    const prevChecks = new Map((prev.checks ?? []).map((c) => [trimmed(c.action), c]))
    return [
      ...(prev.id !== campaign.id
        ? [{ from_id: prev.id, to_id: campaign.id, kind: 'campaign', reason: 'campaign identity recomputed from normalized scenarios/fixture/route' }] : []),
      ...campaign.checks
        .filter((check) => prevChecks.get(check.action) && prevChecks.get(check.action).id !== check.id)
        .map((check) => ({ from_id: prevChecks.get(check.action).id, to_id: check.id, kind: 'check', reason: 'check identity recomputed from normalized action/oracle kind/executed values' })),
    ]
  })
  return rows.sort((a, b) => a.from_id.localeCompare(b.from_id))
}

// Approved deferrals pass through with trimmed fields, sorted by risk id for
// determinism. Approval-shape validation is the schema's job.
export const normalizeDeferred = (rows) => (Array.isArray(rows) ? rows : [])
  .map((row) => Object.fromEntries(Object.entries(row ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])))
  .sort((a, b) => trimmed(a.risk_id).localeCompare(trimmed(b.risk_id)))
