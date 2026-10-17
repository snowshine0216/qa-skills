import { same } from '../spineEvidence/spineProjectionSchema.mjs'
// Coverage-ledger <-> coverage-spine mapping helpers, extracted out of
// runPhase.mjs (batch-8, postValidate domain seam). Shared by
// postValidatePhase3/4c/5a/5b/6 (still in runPhase.mjs at the time of this
// extraction) AND spawnPhase4aShards (loadCoverageSpine, for the shard
// candidate-count estimate) — genuinely cross-cutting infra, not one phase's
// private logic, so it moves ahead of any of its dependents (same pattern as
// batch-8 step 1's validationRunner.mjs and step 4's
// requestFulfillmentTracking.mjs).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson } from '../../../../../lib/json-io.mjs'
import { augmentSpineMappingFromDraft, validateSpineCoverage, validateVocabulary } from './spineCoverageValidator.mjs'
import { apiEvidenceClientJourneyFailures } from './apiEvidenceClientJourney.mjs'

// Pure: rough per-run evidence-size signal feeding the priority budget (Task
// 2.3, spec §3). Counts populated rows under `## Scenario Mapping Table` —
// the same section validateCoverageLedger inspects — mirroring the FULL
// extractScenarioRows rule from qaPlanValidators.mjs: header/separator skip
// PLUS the >= 5 cells (minCells) filter that drops stray short lines (e.g. a
// bare `- note` bullet or a truncated 2-cell `| a | b |` row) so they are not
// miscounted as scenario rows (not exported from there, so reimplemented
// locally rather than widening that module's surface for this placeholder
// metric).
export function countLedgerRows(content) {
  const MIN_CELLS = 5
  const heading = '## Scenario Mapping Table'
  const text = String(content || '')
  const start = text.indexOf(`${heading}\n`)
  if (start === -1) return 0
  const rest = text.slice(start + heading.length + 1)
  const nextHeadingOffset = rest.search(/\n##\s+/)
  const section = (nextHeadingOffset === -1 ? rest : rest.slice(0, nextHeadingOffset)).trim()
  if (!section || /^-?\s*none\s*$/i.test(section)) return 0
  const lines = section.split('\n').map((line) => line.trim())
  const skipIndices = new Set()
  lines.forEach((line, index) => {
    if (!/^\|[\s\-:|]+\|$/.test(line)) return
    skipIndices.add(index)
    if (index > 0) skipIndices.add(index - 1)
  })
  return lines
    .filter((line, index) => !skipIndices.has(index) && (line.startsWith('- ') || line.startsWith('|')))
    .map((line) => (line.startsWith('- ')
      ? line.slice(2).split('|').map((cell) => cell.trim())
      : line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())))
    .filter((cells) => cells.length >= MIN_CELLS).length
}

// I/O: load coverage_spine.json — used by the phase-6
// vocabulary/spine-coverage validators (Task 3.5, spec §3-§4). Run-dir root,
// not context/ — matches the phase 2.5 writer's contract
// (docs/2026-07-11-qa-plan-structural-coverage/items/001-plan.md:2340, Task
// 4.5: `const spinePath = join(runDir, 'coverage_spine.json')`). Absent file
// -> {} (pre-Milestone-④ runs have no spine at all, and postValidatePhase6
// skips its validators entirely when `{}.platform_matrix` is undefined;
// countSpineDimensionValues({}) is 0). Malformed JSON -> {} too, same
// degrade-not-crash policy as loadAuditSidecar. NOTE: phase-3 call sites
// (postValidatePhase3, preparePhase3Artifacts) do NOT use this — they use
// the strict loadCoverageSpineOrThrow below (Task 4.6 review fix, spec §2).
// By the time phase 6 runs, a malformed spine would already have hard-failed
// phase 3, so this permissive loader never actually masks a corrupted spine
// in practice; it stays permissive here to keep pre-Milestone-④ (no phase
// 2.5 at all) runs green.
export async function loadCoverageSpine(runDir, featureId) {
  const spinePath = join(runDir, 'coverage_spine.json')
  if (!(await fileExists(spinePath))) return {}
  try {
    return await readJson(spinePath, {})
  } catch (err) {
    console.warn(`coverage_spine.json at ${spinePath} is not valid JSON (${err.message}); treating as absent.`)
    return {}
  }
}

// I/O: strict variant of loadCoverageSpine for the two phase-3 call sites
// (Task 4.6 review fix, controller decision, spec §2). Absent file -> {}
// (same back-compat degrade as loadCoverageSpine — pre-Milestone-④ runs have
// no spine at all). MALFORMED-but-present file -> throws
// PHASE_3_MALFORMED_SPINE rather than degrading: a malformed spine is a
// corrupted run artifact, not an unreachable source, so silently seeding
// zero rows would be the exact silent-drop failure mode spec §2 exists to
// prevent. Mirrors runPhase2_5.mjs's loadExistingSpineOrThrow contract
// (same distinguish-ENOENT-from-parse-error shape, same "regenerate or fix"
// remediation), keyed to a phase-3-specific marker so the two phases' failure
// modes are independently greppable.
export async function loadCoverageSpineOrThrow(runDir, featureId) {
  const spinePath = join(runDir, 'coverage_spine.json')
  if (!(await fileExists(spinePath))) return {}
  try {
    return await readJson(spinePath, {})
  } catch (err) {
    throw new Error(
      `PHASE_3_MALFORMED_SPINE: ${spinePath} (feature ${featureId}) is not valid JSON: ${err.message}. ` +
      'Regenerate via phase2_5 or fix the file, then re-run with --resume.'
    )
  }
}

// Pure: normalize one seedLedgerFromSpine row into the ledger-candidate shape
// coverageLedger.mjs's normalizeCandidate expects. The id-chain contract
// (expandSpineToLedgerRows -> validateSpineCoverage -> buildLedgerMappingTable)
// requires knowledge_pack_row_id to be set to EXACTLY the spine row's `id`
// string (`${dimensionId}:${value}` or the interaction id) — no renaming, no
// similarity matching. `title` seeds a human-readable placeholder (the id
// itself); the phase-3 agent that rewrites the ledger is expected to replace
// it with a real scenario title where one exists. Non-spine rows (analog-gate
// candidates already ledger-shaped) pass through unchanged.
export function toLedgerCandidate(row) {
  if (row.origin !== 'spine') return row
  return {
    knowledge_pack_row_id: row.id,
    row_type: row.kind,
    title: row.id,
    status: row.status,
    match_method: 'spine',
    query_source: row.source,
  }
}

// Pure: ledger candidates -> {row_id: title}, the "resolves to a live
// scenario title" mapping validateSpineCoverage checks a spine row id
// against (spec §4). knowledge_pack_row_id is the id column of the ledger's
// Scenario Mapping Table; Milestone ④'s spine resolver (phase 2.5) is
// expected to populate it with the same dimensionId:value / interaction-id
// strings the spine uses, so a spine row and a ledger row line up by exact
// id — no similarity matching.
export function buildLedgerMappingTable(coverageLedgerDocument) {
  const candidates = Array.isArray(coverageLedgerDocument?.candidates) ? coverageLedgerDocument.candidates : []
  return Object.fromEntries(
    candidates
      .filter((candidate) => candidate.knowledge_pack_row_id && candidate.title)
      .map((candidate) => [candidate.knowledge_pack_row_id, candidate.title]),
  )
}

// Item 005 (fourth live defect): the spine-coverage mapping table the 4c/6 validation
// call sites hand to validateSpineCoverage. Legacy mode: byte-identical to
// buildLedgerMappingTable (no augmentation) — the ledger's Scenario Mapping Table is
// the sole authority, exactly as before. EXHAUSTIVE mode (task.drafting_mode stamp,
// never live env): per-value scenarios are born in phase 4a AFTER phase 3 authored the
// ledger, so `<dim>:<value>` rows carry dangling phase-3 placeholder titles — the
// mapping is mechanically augmented from the draft's own scenarios before validation
// (augmentSpineMappingFromDraft; ledger entries resolving to a live scenario keep
// precedence, derivation fills only absent/dangling ids). Phase 4b has no
// spine-coverage call site — only 4c and 6 consult this.
// Augments in BOTH drafting modes. This was exhaustive-only, with legacy pinned
// as "byte-identical, no derived entries" — but `seedLedgerFromSpine` seeds
// placeholder candidates (title === knowledge_pack_row_id) UNCONDITIONALLY, so
// any legacy run carrying a coverage spine built a mapping whose every entry
// named a title no live scenario has. Phase 6's spine-coverage gate then failed
// every dimension-value row, and its `return_to_phase: phase5b` bounce could not
// clear it: no draft edit can fix a mapping defect. Legacy + spine was
// structurally unpassable (observed on the BCIN-8194 live run, 40/40 rows).
//
// Safe because augmentSpineMappingFromDraft yields to reality — a ledger entry
// that resolves to a LIVE scenario always wins, so this only fills entries that
// were already dead, and a spine value no scenario proves stays underived and
// still fails the gate.
export function resolveSpineMappingTable(task, coverageLedger, scenarios, spine, { mode, explicitMapping, projection } = {}) {
  if (mode === 'projected') {
    if (!projection?.ok || projection.mode !== 'projected') throw new Error('projected mapping requires checked authority')
    if (!explicitMapping || typeof explicitMapping !== 'object' || Array.isArray(explicitMapping)) throw new Error('projected mapping requires explicit mapping')
    return structuredClone(explicitMapping)
  }
  const base = buildLedgerMappingTable(coverageLedger)
  return augmentSpineMappingFromDraft(spine, scenarios, base)
}

// I/O: load the coverage_ledger_<featureId>.json sidecar phase 3 writes
// alongside the markdown ledger. Absent file -> null (same "not yet built"
// signal as before phase 3 has run).
export async function loadCoverageLedgerDocument(featureId, runDir) {
  const jsonPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  if (!(await fileExists(jsonPath))) return null
  return JSON.parse(await readFile(jsonPath, 'utf8'))
}

// Pure: build zero or three runValidations check entries for the phase6
// spine-coverage/vocabulary/api-journey validators (Task 3.5, spec §3-§4,
// ADR 0012/0015). Mirrors buildAuditSidecarShapeCheck's zero-or-N pattern:
// skipped entirely (no entries) when spine.platform_matrix is absent —
// pre-Milestone-④ runs have no coverage_spine.json (loadCoverageSpine
// returns {}), keeping the pipeline green. Extracted (rather than left as
// an inline ternary spread) so "spine absent -> contributes nothing" is
// directly testable without a heavy phase6 fixture.
export function buildSpineValidationChecks(spine, parsedScenarios, spineMappingTable, advisoryContext, { projection, strictProof, technicalPlan } = {}) {
  if (technicalPlan && strictProof?.technicalPlan && !same(technicalPlan, strictProof.technicalPlan)) return [{ label: 'projected technical plan generation', result: { ok: false, failures: ['conflicting current technicalPlan inputs'] }, advisoryContext }]
  const currentTechnicalPlan = strictProof?.technicalPlan ?? technicalPlan
  if (projection?.mode === 'projected' && (!projection.ok || !strictProof)) return [{ label: 'projected source authority', result: { ok: false, failures: projection.failures?.length ? projection.failures : ['missing projected strict source proof'] }, advisoryContext }]
  if (!spine?.platform_matrix) return []
  const apiJourneyFailures = apiEvidenceClientJourneyFailures(spine, parsedScenarios, { projection, mapping: spineMappingTable, technicalPlan: currentTechnicalPlan })
  return [
    ...(strictProof ? [{ label: 'strict source obligation proof', result: { ok: strictProof.status === 'pass', failures: strictProof.failures }, advisoryContext }] : []),
    { label: 'phase6 vocabulary tuple membership', result: validateVocabulary(parsedScenarios, spine.platform_matrix, spine.dimensions), advisoryContext },
    { label: 'phase6 spine coverage', result: validateSpineCoverage(spine, parsedScenarios, spineMappingTable, { projection, technicalPlan: currentTechnicalPlan }), advisoryContext },
    { label: 'api-evidenced client journey', result: { ok: apiJourneyFailures.length === 0, failures: apiJourneyFailures }, advisoryContext },
  ]
}
