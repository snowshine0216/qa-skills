import { checkpointHeaderContext } from './checkpointHeaderContext.mjs'
import { descriptionSourceContext } from '../test-plan/checkpointDescriptionContext.mjs'
import { checkpointPresentationSha256 } from '../test-plan/checkpointPresentation.mjs'
import { finalizeReviewRequest, HARD_REVIEW_PROMPT_CEILING_BYTES, HARD_LOCAL_REVIEW_PROMPT_CEILING_BYTES } from './reviewPromptPolicy.mjs'
export { REVIEW_PROMPT_TOO_LARGE, HARD_REVIEW_PROMPT_CEILING_BYTES, HARD_LOCAL_REVIEW_PROMPT_CEILING_BYTES } from './reviewPromptPolicy.mjs'
import { buildRubrics, formatReviewPrompt } from './reviewRubrics.mjs'
import { redactPlanAccess, redactParsedPlanAccess, PLAN_ACCESS_REFERENCE_LEGEND } from '../test-plan/planAccessRedaction.mjs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { reviewInputFingerprint } from './shardReviewResult.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { isSubObjectV1, parseMatrix } from '../test-plan/subObjectV1.mjs'

// Pure: one ground-truth check line, dispatched on `check_kind` (same defect class as
// fix A3 part 3 / Task 8 — see progressScaffold.mjs's formatCheckLine for the reference
// pattern). An ACCEPTANCE check (action/expected, no dimension/value) renders
// `<action> → <expected>`; every other check — an ITERATION check (dimension/value),
// including the pre-existing null-dimension parity canary, AND a legacy (schema-1)
// check with no `check_kind` field at all — renders exactly as before:
// `<dimension> = <value>`. Never branch on dimension/value being null/undefined
// directly: the null-dimension canary must keep rendering literally "null = null".
function formatCheckLine(c) {
  const body = c.check_kind === 'acceptance' ? `${c.action} → ${c.expected}` : `${c.dimension} = ${c.value}`
  return `- \`${c.check_id}\` on \`${c.unit_id}\`: ${body} (fixture: ${c.fixture_name ?? 'none'})`
}

// Pure: render the frozen coverage_execution_manifest as ground truth for the
// reviewer (Task 5 / ADR 0024 decision 10). Structural presence is already proven by
// the deterministic gate before this prompt is ever built — this block exists so the
// reviewer can judge mode-appropriateness and projection fidelity AGAINST the exact
// contract, instead of only against the Markdown's own internal consistency.
function formatManifestGroundTruth(manifest) {
  if (!manifest) return ''
  const units = (manifest.execution_units || [])
    .map((u) => `- \`${u.id}\` (${u.coverage_depth ?? u.kind}) — source ${u.source_scenario_id}, ${u.surface}/${u.mode}`)
    .join('\n') || '(none)'
  const checks = (manifest.checks || [])
    .map(formatCheckLine)
    .join('\n') || '(none)'
  return `## Coverage Execution Manifest (Ground Truth, content_hash ${manifest.content_hash ?? '(unfrozen)'})

Structural completeness (every unit/check/fixture/dependency/count below is present in
test_progress.md) has ALREADY been proven deterministically before you were dispatched —
do not re-judge it and do not score it. Judge only whether each check's projected action
is mode-appropriate for its declared value, and whether the projection faithfully
communicates this manifest's master/secondary distinction.

**Execution units:**
${units}

**Checks:**
${checks}`
}

// Pure: render the raw source-plan declarations (Applies to:/Iterates: lines and
// their surrounding scenario text) as ground truth, so the reviewer can compare the
// projection's actions/oracles against what the QA plan actually declared.
function formatSourceDeclarations(sourcePlanText) {
  if (!sourcePlanText) return ''
  return `## Source Plan Declarations (Ground Truth)

\`\`\`
${sourcePlanText}
\`\`\``
}

export function buildReviewPrompt({
  testPlanText = '',
  rubrics = null,
  objectsToCreate = null,
  strategyTestRunDir,
  manifest = null,
  sourcePlanText = null,
} = {}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildReviewPrompt: strategyTestRunDir is required')
  }
  const resolvedRubrics = rubrics ?? buildRubrics()
  const rubricObjects = resolvedRubrics.map((r) =>
    typeof r === 'object' && r !== null && 'id' in r
      ? r
      : { id: String(r), name: String(r), weight: 0, description: String(r) }
  )
  const preamble = buildPreamble({ runDir: strategyTestRunDir }) + '\n\n' + PLAN_ACCESS_REFERENCE_LEGEND
  const groundTruth = [formatManifestGroundTruth(manifest), formatSourceDeclarations(sourcePlanText)]
    .filter(Boolean)
    .join('\n\n')
  return formatReviewPrompt(rubricObjects, redactPlanAccess(testPlanText), objectsToCreate, preamble, groundTruth)
}

// ── Task 14 (Increment 3): coverage-contract v2 structured per-target review ────
//
// V1's buildReviewPrompt (above) reviews the WHOLE assembled test_progress.md as
// free-form Markdown. V2 reviews exactly ONE target at a time — a single progress
// shard, or the shared header — and requires the reviewer to return validated JSON
// (shardReviewResult.mjs's closed union) instead. Every function below is pure: no
// fs/path imports, only rendering + hashing of already-loaded manifest/plan/objects/
// env data — shardedReviewStage.mjs (the I/O stage) is the only caller.
//
// input_hashes slice mapping (interfaces: "slices are canonical lean bytes of the
// exact header inputs"): buildProgressHeader's own three inputs are
// (manifest, envInfo, objects) — header_slice fields map onto them 1:1
// (manifest_slice=manifest summary, source_slice=envInfo, objects_slice=objects
// summary). A LOCAL
// (shard) review instead slices each of those three down to exactly what THIS
// shard's units reference — the SAME slicing shardContext.mjs's planner prompt
// uses (own units/checks, referenced source-plan scenarios, referenced
// fixtures/bindings) — so "source_slice" for a shard genuinely means the sliced
// SOURCE QA plan text, while for header it is the full envInfo (header renders no
// scenario/step content at all — envInfo is its third real input).

// ── Local (shard) slices ─────────────────────────────────────────────────────

function unitIndex(manifest) {
  return new Map((manifest?.execution_units || []).map((u) => [u.id, u]))
}

function localManifestSlice(unitIds, manifest) {
  const unitById = unitIndex(manifest)
  const units = unitIds.map((id) => unitById.get(id)).filter(Boolean)
  const checks = (manifest?.checks || []).filter((c) => unitIds.includes(c.unit_id))
  return { units, checks }
}

function scenarioIdsForUnits(unitIds, manifest) {
  const unitById = unitIndex(manifest)
  return [...new Set(unitIds.map((id) => unitById.get(id)?.source_scenario_id).filter(Boolean))]
}

function localSourceSlice(unitIds, manifest, parsedPlan) {
  const scenarioIds = scenarioIdsForUnits(unitIds, manifest)
  const scenarioById = new Map((parsedPlan?.scenarios || []).map((s) => [s.id, s]))
  const scenarios = scenarioIds.map((id) => scenarioById.get(id)).filter(Boolean)
    .map((s) => ({ id: s.id, title: s.title, steps: s.steps || [] }))
  return { scenarios }
}

function referencedFixtureNames(unitIds, checks) {
  return [...new Set((checks || []).filter((c) => unitIds.includes(c.unit_id)).map((c) => c.fixture_name).filter(Boolean))]
}

// Shared by header summary and local objects slice: names/types/flags/locations,
// never scenarios[], creation_steps, or when_to_use.
function leanObjectEntry(entry) {
  return {
    name: entry.name,
    object_type: entry.object_type,
    created: entry.created,
    reused_from_inventory: entry.reused_from_inventory,
    target_location: entry.target_location,
  }
}

function localObjectsSlice(unitIds, manifest, parsedPlan, objects) {
  const fixtureNames = referencedFixtureNames(unitIds, manifest?.checks)
  const scenarioIds = scenarioIdsForUnits(unitIds, manifest)
  if (!objects) return { fixture_names: fixtureNames, objects: [], bindings: [] }
  if (isSubObjectV1(objects)) {
    const model = parseMatrix(objects)
    const byName = new Map(Object.values(model.objectsById).map((o) => [o.name, o]))
    const matched = fixtureNames.map((n) => byName.get(n)).filter(Boolean).map((o) => ({ id: o.id, name: o.name, type: o.type }))
    return { fixture_names: fixtureNames, objects: matched, bindings: [] }
  }
  const byName = new Map([...(objects.strategy_objects || []), ...(objects.standalone_files || [])].map((o) => [o.name, o]))
  const matched = fixtureNames.map((n) => byName.get(n)).filter(Boolean).map(leanObjectEntry)
  const scenarioSet = new Set(scenarioIds)
  const bindings = (objects.iteration_fixture_bindings || []).filter((b) => scenarioSet.has(b.source_scenario_id))
  return { fixture_names: fixtureNames, objects: matched, bindings }
}

// ── Rendering shared by both target kinds ───────────────────────────────────

function renderRubricTable(rubrics) {
  return rubrics.map((r) => `| ${r.id} | ${r.name} | ${r.weight}% | ${r.description} |`).join('\n')
}

function renderTargetJson(target) {
  return JSON.stringify(target)
}

function renderOutputSpec({ target, inputHashes, rubrics, findingShapeExample }) {
  const scoreFieldLines = rubrics.map((r) => `    "${r.id}": <0-10>`).join(',\n')
  return `## Output Format

Return EXACTLY one JSON object — no Markdown wrapper, no code fence, no extra prose —
matching this shape:

\`\`\`json
{
  "target": ${renderTargetJson(target)},
  "input_hashes": ${JSON.stringify(inputHashes, null, 2)},
  "scores": {
${scoreFieldLines}
  },
  "findings": [${findingShapeExample}],
  "verdict": "PASS" or "FAIL"
}
\`\`\`

Copy \`target\` and \`input_hashes\` back EXACTLY as shown above — never recompute, reformat,
or alter them. Score every criterion above from 0 through 10. \`verdict\` must be "PASS" iff
the weighted average of the scores above (normalized by their own weights) is >= 7, else
"FAIL". Include one \`findings\` entry for every criterion scored below 7; omit passing
criteria. Never invent a rubric_id outside the table above.`
}

function localFindingShapeExample(shardId) {
  return `{ "rubric_id": "...", "message": "...", "shard_id": ${JSON.stringify(shardId)}, "unit_ids": ["..."] }`
}

const HEADER_FINDING_SHAPE_EXAMPLE = '{ "rubric_id": "...", "message": "...", "classification": "source_data" | "builder_defect", "unit_ids": [] }'

/**
 * Pure: build the structured LOCAL (shard) review request — prompt text plus the
 * expected `input_hashes` the reviewer must echo back. `shard` is
 * `{ id, unitIds, text }` (the shard's own descriptor + its exact current canonical
 * bytes). Throws `REVIEW_PROMPT_TOO_LARGE` rather than silently truncating when the
 * rendered prompt exceeds the hard 256 KiB local reviewer-prompt ceiling.
 *
 * @returns {{ prompt: string, inputHashes: object }}
 */
// Pure: the same exact slices feed prompt rendering and approval validation.
function localReviewInputs({ shard, headerText, manifest, parsedPlan, objects, rubrics, checkpointPresentation }) {
  const manifestSliceObj = localManifestSlice(shard.unitIds, manifest)
  const sourceSliceObj = localSourceSlice(shard.unitIds, manifest, parsedPlan)
  const objectsSliceObj = localObjectsSlice(shard.unitIds, manifest, parsedPlan, objects)
  const manifestSliceBytes = canonicalLeanJson(manifestSliceObj)
  const sourceSliceBytes = canonicalLeanJson(sourceSliceObj)
  const objectsSliceBytes = canonicalLeanJson(objectsSliceObj)
  const rubricBytes = canonicalLeanJson(rubrics)

  const inputHashes = reviewInputFingerprint({
    targetBytes: shard.text, headerBytes: headerText,
    manifestSliceBytes, sourceSliceBytes, objectsSliceBytes, rubricBytes,
    checkpointPresentationSha256: checkpointPresentation ? checkpointPresentationSha256(checkpointPresentation) : null,
  })
  return { manifestSliceObj, sourceSliceObj, objectsSliceObj, inputHashes }
}
export function buildLocalReviewInputHashes(input) {
  return localReviewInputs(input).inputHashes
}

export function buildLocalReviewRequest({ shard, headerText, manifest, parsedPlan, objects, rubrics, strategyTestRunDir, checkpointPresentation = null }) {
  const { manifestSliceObj, sourceSliceObj, objectsSliceObj, inputHashes } = localReviewInputs({ shard, headerText, manifest, parsedPlan, objects, rubrics, checkpointPresentation })
  const target = { kind: 'shard', shard_id: shard.id }
  const preamble = buildPreamble({ runDir: strategyTestRunDir }) + '\n\n' + PLAN_ACCESS_REFERENCE_LEGEND

  const prompt = `${checkpointPresentation ? `## Resolved checkpoint source context\n${canonicalLeanJson(descriptionSourceContext(shard.unitIds, manifest, parsedPlan))}\n\nFor a description finding, use existing step_specificity or iteration_execution_quality scores and include rewrite_target: "description" plus exact owned check_ids in that finding. Setup-only findings retain their historical four-field shape. A description failure requires staged JSON reauthoring; a Setup edit cannot repair it.\n\n## Frozen checkpoint presentation\n${canonicalLeanJson({ ...checkpointPresentation, entries: checkpointPresentation.entries.filter((e) => typeof shard !== 'undefined' && shard.unitIds.includes(e.unit_id)) })}\n\nJudge checkpoint_actionability and checkpoint_semantic_fidelity inside the existing step-quality and coverage rubric scores. Review every supplied acceptance, iteration, parity and negative check against source action/oracle, value, fixture and prerequisites. Exact identity validation does not prove semantic fidelity.\n` : ''}${preamble}
# Structured Test-Plan Review — shard "${shard.id}"

You are reviewing ONE shard of a larger coverage-contract v2 test plan. Structural
completeness (every unit/check/fixture/dependency/count) has ALREADY been proven by a
deterministic gate before you were dispatched — do not re-judge it. Judge only the
qualitative criteria in the rubric table below.

## Shard Content (passwords masked; input hashes bind original bytes)

\`\`\`markdown
${redactPlanAccess(shard.text, headerText)}
\`\`\`

## Shared Header (context only — not the target of this review)

\`\`\`markdown
${redactPlanAccess(headerText)}
\`\`\`

## Manifest Slice (Ground Truth — this shard's own units/checks)

\`\`\`json
${JSON.stringify(manifestSliceObj, null, 2)}
\`\`\`

## Source Plan Slice (Ground Truth — this shard's referenced scenarios)

\`\`\`json
${JSON.stringify({ scenarios: redactParsedPlanAccess(sourceSliceObj.scenarios, headerText) }, null, 2)}
\`\`\`

## Objects Slice (Ground Truth — this shard's referenced fixtures/bindings)

\`\`\`json
${JSON.stringify(objectsSliceObj, null, 2)}
\`\`\`

## Rubrics

| ID | Criterion | Weight | Description |
| --- | --- | --- | --- |
${renderRubricTable(rubrics)}

${renderOutputSpec({ target, inputHashes, rubrics, findingShapeExample: localFindingShapeExample(shard.id) })}
`
  return finalizeReviewRequest(prompt, shard.id, HARD_LOCAL_REVIEW_PROMPT_CEILING_BYTES, inputHashes)
}

// Pure: the header review judges ONLY the Prerequisites summary + Environment Pool
// header text, so its manifest ground truth needs coverage counts + fixture NAMES +
// the unsupported-unit list — never the full per-unit/per-check arrays. Embedding the
// whole manifest scales a large plan's header prompt past the 64 KiB reviewer-prompt
// ceiling (per-unit/per-check detail lives in the shards, reviewed separately with
// lean per-shard slices). Summarize instead.
function headerManifestSummary(manifest) {
  const m = manifest ?? {}
  const fixtureNames = [...new Set((m.checks || []).map((c) => c.fixture_name).filter(Boolean))].sort()
  const unsupportedUnits = (m.execution_units || [])
    .filter((u) => u.kind === 'unsupported')
    .map((u) => ({ source_scenario_id: u.source_scenario_id, surface: u.surface, mode: u.mode }))
  return {
    coverage_contract_version: m.coverage_contract_version,
    manifest_schema_version: m.manifest_schema_version,
    expected_counts: m.expected_counts,
    fixture_names: fixtureNames,
    unsupported_units: unsupportedUnits,
    warnings: m.warnings || [],
  }
}

// Pure: header objects ground truth needs fixture names/types/created-or-reused
// flags/target_location + counts — never scenarios[], creation_steps, when_to_use,
// or full binding rows. Embedding the whole objects JSON blows the 64 KiB
// reviewer-prompt ceiling (BCIN-9123: ~50 KiB of strategy_objects). Summarize instead.
function headerObjectsSummary(objects) {
  const o = objects ?? {}
  const strategy_objects = (o.strategy_objects || []).map(leanObjectEntry)
  const standalone_files = (o.standalone_files || []).map(leanObjectEntry)
  return {
    strategy_objects,
    standalone_files,
    strategy_objects_count: strategy_objects.length,
    standalone_files_count: standalone_files.length,
    iteration_fixture_bindings_count: (o.iteration_fixture_bindings || []).length,
    acceptance_fixture_bindings_count: (o.acceptance_fixture_bindings || []).length,
  }
}

/**
 * Pure: build the structured HEADER review request — prompt text plus the expected
 * `input_hashes` the reviewer must echo back. Manifest and objects ground truth are
 * summaries (counts + fixture names / types / created-or-reused flags / locations),
 * not the full arrays, so a large plan's header prompt stays under the 64 KiB
 * ceiling; envInfo maps onto buildProgressHeader's remaining input. This is the
 * whole document's global context, never sliced to a shard.
 *
 * @returns {{ prompt: string, inputHashes: object }}
 */
function headerReviewInputs({ headerText, manifest, envInfo, objects, rubrics, checkpointPresentation }) {
  const manifestSummary = headerManifestSummary(manifest)
  const objectsSummary = headerObjectsSummary(objects)
  const manifestSliceBytes = canonicalLeanJson(manifestSummary)
  const sourceSliceBytes = canonicalLeanJson(envInfo ?? {})
  const objectsSliceBytes = canonicalLeanJson(objectsSummary)
  const rubricBytes = canonicalLeanJson(rubrics)

  const inputHashes = reviewInputFingerprint({
    targetBytes: headerText, headerBytes: headerText,
    manifestSliceBytes, sourceSliceBytes, objectsSliceBytes, rubricBytes,
    checkpointPresentationSha256: checkpointPresentation ? checkpointPresentationSha256(checkpointPresentation) : null,
  })
  return { manifestSummary, objectsSummary, inputHashes }
}
export function buildHeaderReviewInputHashes(input) {
  return headerReviewInputs(input).inputHashes
}

export function buildHeaderReviewRequest({ headerText, manifest, envInfo, objects, rubrics, strategyTestRunDir, checkpointPresentation = null }) {
  const { manifestSummary, objectsSummary, inputHashes } = headerReviewInputs({ headerText, manifest, envInfo, objects, rubrics, checkpointPresentation })
  const target = { kind: 'header' }
  const preamble = buildPreamble({ runDir: strategyTestRunDir }) + '\n\n' + PLAN_ACCESS_REFERENCE_LEGEND

  const prompt = `${checkpointHeaderContext(checkpointPresentation)}${preamble}
# Structured Test-Plan Review — shared header

You are reviewing the SHARED header of a coverage-contract v2 test plan — its
exact-name Prerequisites summary and Environment Pool table. This header carries no
per-unit content (units/checks/Setup steps live in progress shards, reviewed
separately) — judge only the rubrics below, which concern header-level content.

## Header Content (passwords masked; input hashes bind original bytes)

\`\`\`markdown
${redactPlanAccess(headerText)}
\`\`\`

## Manifest Summary (Ground Truth — global — coverage counts + fixture names + unsupported units; per-unit/per-check detail lives in the shards, reviewed separately)

\`\`\`json
${JSON.stringify(manifestSummary, null, 2)}
\`\`\`

## Environment (Ground Truth — global)

\`\`\`json
${JSON.stringify(envInfo ?? {}, null, 2)}
\`\`\`

## Objects Summary (Ground Truth — global — names/types/created-or-reused/target_location + counts; scenarios/creation_steps/bindings live in the shards, reviewed separately)

\`\`\`json
${JSON.stringify(objectsSummary, null, 2)}
\`\`\`

## Rubrics

| ID | Criterion | Weight | Description |
| --- | --- | --- | --- |
${renderRubricTable(rubrics)}

${renderOutputSpec({ target, inputHashes, rubrics, findingShapeExample: HEADER_FINDING_SHAPE_EXAMPLE })}

A FAILING header review classifies each finding as \`source_data\` (the header is
rendering its inputs faithfully — the inputs themselves are wrong/incomplete) or
\`builder_defect\` (the header itself misrenders correct inputs). A header failure never
resets planner shards and is never retried with identical content — surface the
classification and stop.
`
  return finalizeReviewRequest(prompt, 'header', HARD_REVIEW_PROMPT_CEILING_BYTES, inputHashes)
}
