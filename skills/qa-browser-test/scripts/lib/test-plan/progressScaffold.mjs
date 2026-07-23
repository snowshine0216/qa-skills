// Pure: deterministic header + per-unit scaffold rendering for coverage-contract
// v2 test_progress documents. Extracted from testPlanBuilder.mjs's v2 rendering
// branch (Task 4's buildTestPlanPromptV2) into a single source of truth: both the
// v2 prompt builder (testPlanBuilder.mjs) and, later, the sharded progress store
// (Task 12, via progressLayout.mjs's fixed `renderScaffold(unit, manifest)`
// contract) call these same two functions. No fs/path imports — this module only
// renders text from already-loaded manifest/env/objects data.
//
// Actor-ownership (plan-shared-context.md Global Constraints): "manifest owns
// identity/title/depth/fixture/dependencies/check text; planner owns Setup text
// and allowed Notes; runtime owns statuses and checkbox glyphs; summaries and
// aggregate snapshots are derived." buildProgressHeader therefore NEVER renders a
// persisted `## Status Summary` block — that is computed at assembly time from
// live unit/check statuses (progressStatus.mjs), never stored here. See
// coverageValidator.mjs's own comment for why the structural gate independently
// recomputes fixture/dependency lines rather than importing this module: a bug in
// the renderer and a bug in the validator must never be able to silently cancel
// out. This module is the renderer half of that pair; coverageValidator.mjs stays
// untouched.

import { isSubObjectV1, parseMatrix } from './subObjectV1.mjs'

// Small, local duplicate of testPlanBuilder.mjs's own ROLES constant. Not
// imported from there deliberately — testPlanBuilder.mjs imports FROM this
// module (delegating its v2 rendering here), so importing the reverse direction
// would create a two-file import cycle for the sake of sharing three strings.
const ROLES = ['library', 'webstation', 'bi_web']

function buildScenarioTitleIndex(manifest) {
  return new Map((manifest?.source_scenarios || []).map((s) => [s.id, s.title]))
}

// ── Unit scaffold (renderUnitScaffold) ──────────────────────────────────────

// Pure: the `**Fixture:**` line — distinct fixture name(s) bound to this unit's
// checks, comma-joined in first-bound order, or '(none)'.
function formatFixtureLine(unitId, checks) {
  const names = [...new Set((checks || [])
    .filter((c) => c.unit_id === unitId)
    .map((c) => c.fixture_name)
    .filter(Boolean))]
  return names.length > 0 ? names.join(', ') : '(none)'
}

// Pure: the `**Depends on:**` line — every typed dependency edge whose `to` is
// this unit, or '(none)'.
function formatDependsOnLine(unitId, dependencies) {
  const deps = (dependencies || []).filter((d) => d.to === unitId)
  if (deps.length === 0) return '(none)'
  return deps.map((d) => `${d.from} (${d.type})`).join(', ')
}

// Pure: one `**Checks:**` line for a single check, dispatched on `check_kind` (fix A3
// part 3, Task 8). An ACCEPTANCE check (action/expected, no dimension/value) renders
// `<action> → <expected>`; every other check — an ITERATION check (dimension/value),
// including the pre-existing null-dimension parity canary, AND a legacy (schema-1)
// check with no `check_kind` field at all — renders exactly as before this task:
// `<dimension> = <value>`. Never branch on dimension/value being null/undefined
// directly: a null-dimension parity canary (`dimension: null, value: null`) must keep
// rendering literally "null = null", byte-stable, not be mistaken for "no dimension".
function formatCheckLine(c) {
  const fixtureSuffix = c.fixture_name ? ` (fixture: ${c.fixture_name})` : ''
  const body = c.check_kind === 'acceptance' ? `${c.action} → ${c.expected}` : `${c.dimension} = ${c.value}`
  return `- [ ] \`${c.check_id}\` ${body}${fixtureSuffix}`
}

// Pure: the `**Checks:**` list — one `- [ ] \`<check_id>\` ...` line per check
// belonging to this unit, so a later per-line checkbox update can flip exactly
// one line by its check_id, never by position.
function formatChecksList(unitId, checks) {
  const unitChecks = (checks || []).filter((c) => c.unit_id === unitId)
  if (unitChecks.length === 0) return '(none)'
  return unitChecks.map(formatCheckLine).join('\n')
}

/**
 * Pure: render one browser execution unit's fragment — the strict
 * `<!-- unit: id -->` shape progress-tracking/progressFragment.mjs's
 * validateUnitBlock accepts verbatim (see progressScaffold.test.mjs's
 * round-trip test). Deterministically owns anchor, identity, title, pending
 * status, coverage depth, fixture, dependencies, and the immutable Checks list
 * — every field plan-shared-context.md assigns to "manifest owns...". The
 * Setup section is pre-seeded with a single planner-fillable placeholder step
 * (planner owns Setup text; this function only pre-seeds it, never invents
 * step content).
 *
 * Signature is FIXED to 2 args (unit, manifest) per Task 10's
 * partitionProgressUnits(manifest, renderScaffold, policy) contract — the
 * scenario-title lookup that testPlanBuilder.mjs's old formatUnitSection took
 * as a third argument is now derived internally from manifest.source_scenarios.
 *
 * @param {object} unit     - one manifest.execution_units entry (kind: 'browser')
 * @param {object} manifest - the full coverage_execution_manifest (Task 3 shape)
 * @returns {string}
 */
export function renderUnitScaffold(unit, manifest) {
  const scenarioTitleById = buildScenarioTitleIndex(manifest)
  const scenarioTitle = scenarioTitleById.get(unit.source_scenario_id) || unit.source_scenario_id
  return `<!-- unit: ${unit.id} -->
### ${unit.id} — ${scenarioTitle} (${unit.surface}/${unit.mode})
**Status:** ⏳ Pending
**Coverage depth:** ${unit.coverage_depth}
**Fixture:** ${formatFixtureLine(unit.id, manifest.checks)}
**Depends on:** ${formatDependsOnLine(unit.id, manifest.dependencies)}

**Setup:**
1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>

**Checks:**
${formatChecksList(unit.id, manifest.checks)}
`
}

// ── Header (buildProgressHeader) ────────────────────────────────────────────

// Pure: the `## Unsupported Execution Units` table — non-browser-platform
// execution units, visible/counted but never dispatched to a browser lane.
function formatUnsupportedExecutionUnitsSection(manifest, scenarioTitleById) {
  const rows = (manifest?.execution_units || []).filter((u) => u.kind === 'unsupported')
  if (rows.length === 0) return '## Unsupported Execution Units\n\n(none)'
  const tableRows = rows.map((u) => {
    const scenarioTitle = scenarioTitleById.get(u.source_scenario_id) || u.source_scenario_id
    return `| ${u.source_scenario_id} — ${scenarioTitle} | ${u.surface} | ${u.mode} | execution: manual |`
  })
  const note = '*These units are outside the browser-executable platform allowlist. They are ' +
    'visible and counted in coverage accounting but must never be written as unit sections ' +
    'or dispatched to a browser lane — they are tested manually.*'
  return ['## Unsupported Execution Units', '', '| Scenario | Surface | Mode | Execution |', '| --- | --- | --- | --- |',
    ...tableRows, '', note].join('\n')
}

// Pure: the `## Environment Pool` table for the persisted header — differs from
// testPlanBuilder.mjs's LLM-context variant by omitting slot values (the table
// is the source of truth; actual URLs/users live in environment.json). Returns
// '' for legacy (flat url/user) envInfo, matching pre-extraction behavior.
function formatEnvironmentPoolBlock(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = ROLES.map((role) => {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) {
      return `| ${role} | (not configured) | (not configured) |`
    }
    return `| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`
  })
  return `## Environment Pool

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}

*Slot values live in \`environment.json\`. Scenarios reference them below via \`{role.slot.url}\` / \`{role.slot.user}\`.*`
}

// Pure: exact-name Prerequisites summary for the legacy (flat) objects_to_create
// shape — the object_inventory review rubric requires every prerequisite
// referenced by its EXACT name (reviewRubrics.mjs), never a vague paraphrase.
function formatLegacyPrerequisiteSummary(objects) {
  const files = objects.standalone_files || []
  const strategyObjects = objects.strategy_objects || []
  if (files.length === 0 && strategyObjects.length === 0) return '## Prerequisites\n\n(none)'
  const fileNames = files.map((f) => f.name).join(', ') || '(none)'
  const objectNames = strategyObjects.map((o) => o.name).join(', ') || '(none)'
  return `## Prerequisites

**Standalone files:** ${fileNames}
**Strategy objects:** ${objectNames}`
}

// Pure: exact-name Prerequisites summary for the sub-object-v1 (matrix)
// objects_to_create shape — names the single dashboard plus every nested object
// id/name, mirroring the exact-name mandate without duplicating
// testPlanBuilder.mjs's full DB1 Build Inventory dump (that remains v1/LLM-context
// only; the header only needs a summary, not a chapter→page build plan).
function formatMatrixPrerequisiteSummary(objects) {
  const model = parseMatrix(objects)
  const objectNames = Object.values(model.objectsById).map((o) => `\`${o.id}\` ${o.name}`).join(', ') || '(none)'
  return `## Prerequisites

**Dashboard:** ${model.dashboard.name} (id ${model.dashboard.id})
**Objects:** ${objectNames}`
}

// Pure: dispatch to the matrix or legacy exact-name summary, or '(none)' when
// no objects_to_create was supplied at all.
function formatPrerequisiteSummary(objects) {
  if (!objects) return '## Prerequisites\n\n(none)'
  return isSubObjectV1(objects) ? formatMatrixPrerequisiteSummary(objects) : formatLegacyPrerequisiteSummary(objects)
}

/**
 * Pure: build the static, deterministic test_progress header block — title,
 * coverage_contract_version marker, an exact-name Prerequisites summary, the
 * Environment Pool table, and the Unsupported Execution Units table. Every
 * block is independently rendered and non-empty except the Environment Pool
 * (omitted for legacy single-env runs, matching pre-extraction behavior).
 *
 * Deliberately NEVER renders a persisted `## Status Summary` —
 * plan-shared-context.md: "summaries and aggregate snapshots are derived".
 *
 * @param {{ manifest: object, envInfo: object, objects?: object|null }} args
 * @returns {string} header text, ending with exactly one trailing LF
 */
export function buildProgressHeader({ manifest, envInfo, objects = null }) {
  const scenarioTitleById = buildScenarioTitleIndex(manifest)
  const blocks = [
    `# Test Progress — ${envInfo?.project || 'ISSUE_KEY'}`,
    '<!-- coverage_contract_version: 2 -->',
    formatPrerequisiteSummary(objects),
    formatEnvironmentPoolBlock(envInfo),
    formatUnsupportedExecutionUnitsSection(manifest, scenarioTitleById),
  ]
  return `${blocks.map((b) => b.trim()).filter(Boolean).join('\n\n')}\n`
}
