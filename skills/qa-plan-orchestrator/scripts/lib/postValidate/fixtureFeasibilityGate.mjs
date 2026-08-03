// Task 5 Step 5: the fixture-feasibility/observability gate I/O edge, called
// from postValidatePhase5a — and the Task 4B MANDATORY HANDOFF: the run's
// frozen evidence inventory (built from the run dir's context artifacts, the
// same pattern phase3RiskGate uses via readArtifactContents) is passed into
// the value-equivalence validation so P0/P1 evidence-free collapses BLOCK at
// 5a acceptance (references/phase4b-contract.md "Value Equivalence
// Enforcement"). Pure rules live in execution/fixtureFeasibilityContract.mjs +
// execution/observabilityContract.mjs; this module only reads context
// artifacts and coverage_spine.json. Priority ladder is fail-closed like
// partitionDimension: only a P2/P3 dimension stamp demotes findings to
// visible warnings; P0/P1 or a missing stamp blocks. Legacy spines (bare
// string values, no typed metadata) produce no check at all.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadCoverageSpine } from '../spine/coverageLedgerMapping.mjs'
import { mergedChangeIds } from '../context/traceabilityChangeState.mjs'
import { parseDesignContractIds } from './phase3RiskGate.mjs'
import { collectFixtureErrors } from '../execution/fixtureFeasibilityContract.mjs'
import { collectObservabilityErrors } from '../execution/observabilityContract.mjs'
import { COLLAPSE_SUPPORTS, hasGroundedCollapseMechanism } from '../spine/collapseMechanism.mjs'

const isIdToken = (id) => typeof id === 'string' && id.length > 0 && !/\s/.test(id)

// Shared artifact.md#fragment splitter. Consumers may resolve the base to
// their own immutable artifact map and use the fragment to focus a citation.
export function splitArtifactReference(id) {
  const [base, fragment] = String(id ?? '').replace(/^context\//, '').split('#')
  return { base, fragment }
}

async function readArtifactContents(contextDir, fileNames) {
  const entries = await Promise.all(fileNames.map(async (name) => {
    try { return [name, await readFile(join(contextDir, name), 'utf8')] } catch { return [name, ''] }
  }))
  return new Map(entries)
}

// The frozen evidence inventory: parsed change ids, design-contract ids, and
// `artifact.md#fragment` references that resolve against real context text.
// Free-text citations (whitespace) never resolve for id-shaped classes.
export async function buildFrozenEvidenceResolver(contextDir, featureId) {
  const names = await readdir(contextDir).catch(() => [])
  const contents = await readArtifactContents(contextDir, names)
  // MERGED changes only. An unmerged pull request describes code that is not in
  // the product, so it can never prove that two values behave alike — and the
  // BCIN-8194 spine cited exactly such a PR (`PR-16260`, still open) as the
  // evidence for a cross-surface collapse. Keeping it out of the inventory is
  // the whole enforcement: every citation resolves through here, so the
  // existing fail-closed paths (equivalenceIssues below, valueEquivalence's
  // classPlan, the phase-7 promotion) reject it without a new gate.
  // Legacy-tolerant — an artifact with no `state` column still yields every id.
  const changeIds = mergedChangeIds(contents.get(`github_traceability_${featureId}.md`) ?? '')
  const contractIds = new Set(parseDesignContractIds(contents.get(`design_contracts_${featureId}.md`) ?? ''))
  const resolves = (id) => {
    if (typeof id !== 'string' || id.trim().length === 0) return false
    if (isIdToken(id) && (changeIds.has(id) || contractIds.has(id))) return true
    const { base, fragment } = splitArtifactReference(id)
    const content = contents.get(base) ?? contents.get(`${base}.md`)
    if (content === undefined || content === '') return false
    return fragment === undefined || content.includes(fragment)
  }
  resolves.mechanismMatches = ({ evidence_id, locator, quote }) => {
    const { base } = splitArtifactReference(evidence_id)
    const direct = contents.get(base) ?? contents.get(`${base}.md`)
    const candidates = direct === undefined
      ? [...contents.values()].filter((body) => body.includes(evidence_id))
      : [direct]
    return candidates.some((body) => body.includes(locator) && body.includes(quote))
  }
  return resolves
}

function equivalenceIssues(dimId, v, resolves) {
  if (v.role !== 'collapsed' && v.role !== 'promoted') return []
  const ids = v.evidence_ids ?? v.evidence_refs ?? []
  if (v.equivalence_status === 'verified') {
    if (ids.length === 0 || !ids.every(resolves)) {
      return [`dimension "${dimId}" value "${v.value}" claims verified equivalence but its evidence does not resolve against the run's frozen evidence inventory — free-text citations cannot prove collapse`]
    }
    // Finding 4 (review round 1): `partitionDimension` requires collapse
    // evidence `supports` in {shared-path, common-oracle}, but the persisted
    // per-value shape folded it into the free-text `reason` — nothing here
    // could check it. The resolver must persist `collapse_supports` on every
    // collapsed value; a verified P0/P1 collapse missing it (or carrying an
    // unknown value) blocks with an actionable message naming the dimension.
    if (v.role === 'collapsed' && !COLLAPSE_SUPPORTS.includes(v.collapse_supports)) {
      return [`dimension "${dimId}" value "${v.value}" claims a verified collapse but is missing collapse_supports (allowed: ${COLLAPSE_SUPPORTS.join('/')}) — the resolver must stamp collapse_supports on every collapsed value`]
    }
    const mechanismEvidence = {
      supports: v.collapse_supports,
      evidence_ids: ids,
      mechanism: v.collapse_mechanism,
    }
    if (v.role === 'collapsed' && !hasGroundedCollapseMechanism(mechanismEvidence, resolves)) {
      return [`dimension "${dimId}" value "${v.value}" claims a verified collapse but its collapse mechanism locator and quote do not resolve against the cited evidence`]
    }
    return []
  }
  return [`dimension "${dimId}" value "${v.value}" has unresolved equivalence (equivalence_status "${v.equivalence_status ?? 'missing'}")`]
}

function feasibilityIssues(dimId, v, resolves) {
  if (!v.feasibility || typeof v.feasibility !== 'object') return []
  const f = v.feasibility
  const record = {
    name: `${dimId}:${v.value}`,
    feasibility: { status: f.status, evidence_refs: f.evidence_refs ?? f.evidence_ids ?? [] },
    requires_native_editor: f.requires_native_editor,
    capabilities: f.capabilities,
    parity_evidence: f.parity_evidence,
    creation_route: f.creation_route,
    attempts: f.attempts,
  }
  // Finding 3 (review round 1): the spine-resolver schema teaches a plural
  // `routes[]`, but the qa-dep-classifier schema this task shipped teaches a
  // SINGULAR `feasibility.execution_route` — honor both shapes (union, deduped)
  // so a value authored either way is checked; fail-closed, never fail-open.
  const routes = [...new Set([
    ...(Array.isArray(f.routes) ? f.routes : []),
    ...(f.execution_route !== undefined ? [f.execution_route] : []),
  ])]
  const effectiveRoutes = routes.length > 0 ? routes : [undefined]
  return effectiveRoutes.flatMap((route) => collectFixtureErrors({ ...record, execution_route: route }, { resolves }))
}

function observabilityIssues(dimId, v) {
  if (!v.observability || typeof v.observability !== 'object') return []
  const label = `dimension "${dimId}" value "${v.value}" observability`
  const issues = collectObservabilityErrors(v.observability, label)
  if (v.observability.status !== 'verified') {
    issues.push(`${label} preflight is "${v.observability.status}" — P0/P1 execution blocks on false/unverified preflight`)
  }
  return issues
}

// Finding 1 (review round 1): the resolver was never taught to stamp
// `dimensions[].priority`, which made a typed-but-unstamped dimension
// indistinguishable from an actual P0/P1 block — every other value-level
// issue happened to land in `failures` either way, but a CLEAN dimension
// (no other violation) would pass ok:true even with no priority stamp at
// all, silently skipping the "can this safely sample P2/P3?" question.
// This now fires its own actionable failure whenever the stamp is absent
// or not one of P0-P3, independent of whatever else the dimension's values
// do or don't violate — fail-closed stays fail-closed, but the halt message
// now names the dimension and tells the resolver what to do about it.
function priorityStampIssues(dim) {
  const raw = String(dim.priority ?? '')
  if (/^P[0-3]$/i.test(raw)) return []
  return [`dimension "${dim.id}" has typed feasibility/equivalence/observability metadata but no valid priority stamp (found "${dim.priority ?? 'missing'}") — the resolver must stamp dimension.priority to one of P0/P1/P2/P3 before this dimension's P0/P1-block vs P2/P3-sample state can be evaluated`]
}

// Pure over loaded data: split every typed-metadata issue into blocking
// failures (P0/P1 or unstamped — fail-closed) vs visible warnings (P2/P3).
export function evaluateSpineFixtureGate(spine, resolves) {
  const failures = []
  const warnings = []
  let typedDimensions = 0
  for (const dim of Array.isArray(spine?.dimensions) ? spine.dimensions : []) {
    const typed = (Array.isArray(dim?.values) ? dim.values : [])
      .filter((v) => v && typeof v === 'object' && (v.role !== undefined || v.feasibility !== undefined || v.observability !== undefined))
    if (typed.length === 0) continue
    typedDimensions += 1
    failures.push(...priorityStampIssues(dim))
    const sink = /^P[23]$/i.test(String(dim.priority ?? '')) ? warnings : failures
    for (const v of typed) {
      sink.push(...equivalenceIssues(dim.id, v, resolves), ...feasibilityIssues(dim.id, v, resolves), ...observabilityIssues(dim.id, v))
    }
  }
  return { failures, warnings, typedDimensions }
}

// I/O edge: returns runValidations-shaped checks ([] when legacy-inert).
export async function buildFixtureFeasibilityChecks({ featureId, runDir, phaseId }) {
  const spine = await loadCoverageSpine(runDir, featureId)
  if (!Array.isArray(spine?.dimensions) || spine.dimensions.length === 0) return []
  const resolves = await buildFrozenEvidenceResolver(join(runDir, 'context'), featureId)
  const { failures, warnings, typedDimensions } = evaluateSpineFixtureGate(spine, resolves)
  if (typedDimensions === 0) return []
  return [{ label: `${phaseId} fixture feasibility gate`, result: { ok: failures.length === 0, failures, warnings } }]
}
