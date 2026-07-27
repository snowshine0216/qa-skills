// Pure: bounded, per-shard planner prompt context (Task 13, Increment 3 —
// "Build bounded shard context and resumable planner waves"). Slices a
// coverage_execution_manifest.json (Task 3 shape) down to exactly what ONE
// progress shard's planner dispatch needs — its own units/checks, the source
// scenarios those units come from, dependency edges that touch the shard,
// compact stubs for the OTHER endpoint of any cross-shard edge, the fixtures/
// objects/bindings those checks reference, and environment data. It never
// includes an unrelated shard's units/checks, and never dumps a full
// aggregate (all scenarios, all objects, the whole manifest) wholesale — see
// plan-shared-context.md Global Constraints: "hard planner-prompt and
// staged-shard ceilings 64 KiB UTF-8 each".
//
// No fs/path imports — this module only transforms already-loaded
// manifest/plan/objects/env data into a prompt string. Reuses
// renderUnitScaffold (progressScaffold.mjs) for the shard's own units — the
// SAME renderer test_progress/shards/*.md is seeded with, so a planner edit
// maps byte-for-byte onto what progressStore.mjs's promoteProgressShard
// expects back.

import { renderUnitScaffold } from './progressScaffold.mjs'
import { resolveCommonSetupRefs } from './commonSetup.mjs'
import { isSubObjectV1, parseMatrix } from './subObjectV1.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'

export const SHARD_PROMPT_TOO_LARGE = 'SHARD_PROMPT_TOO_LARGE'
// Global constraint: "hard planner-prompt ... ceilings 64 KiB UTF-8 each".
export const HARD_SHARD_PROMPT_CEILING_BYTES = 64 * 1024

const ROLES = ['library', 'webstation', 'bi_web']

class ShardContextError extends Error {
  constructor(code, message, context = {}) {
    super(`${code}: ${message}`)
    Object.assign(this, context, { name: 'ShardContextError', code })
  }
}

function byteLength(text) {
  return Buffer.byteLength(text, 'utf8')
}

function unitIndex(manifest) {
  return new Map((manifest.execution_units || []).map((u) => [u.id, u]))
}

// ── This shard's own units/checks (the exact scaffold shape shards store) ──
function renderShardUnits(unitIds, manifest, unitById) {
  return unitIds.map((id) => {
    const unit = unitById.get(id)
    if (!unit) {
      throw new ShardContextError('SHARD_UNIT_NOT_IN_MANIFEST',
        `shard references unit "${id}" not present in the coverage execution manifest`, { unitId: id })
    }
    return renderUnitScaffold(unit, manifest)
  }).join('\n')
}

// ── Referenced source scenarios (compact — only scenarios this shard's units
// actually come from, never the full source-plan scenario list) ───────────
function scenarioIdsForUnits(unitIds, unitById) {
  return [...new Set(unitIds.map((id) => unitById.get(id)?.source_scenario_id).filter(Boolean))]
}

function formatReferencedScenario(scenario, commonSetupBlocks) {
  const { steps } = resolveCommonSetupRefs(scenario.steps || [], commonSetupBlocks)
  const stepsText = steps.map((s, i) => `  ${i + 1}. ${s.action}${s.expected ? ` → ${s.expected}` : ''}`).join('\n')
  return `### ${scenario.id}: ${scenario.title}\n${stepsText}`
}

function renderReferencedScenarios(scenarioIds, parsedPlan) {
  const scenarioById = new Map((parsedPlan?.scenarios || []).map((s) => [s.id, s]))
  const blocks = scenarioIds
    .map((id) => scenarioById.get(id))
    .filter(Boolean)
    .map((s) => formatReferencedScenario(s, parsedPlan?.commonSetup))
  return blocks.length > 0 ? blocks.join('\n\n') : '(none)'
}

// ── Dependency edges touching the shard + compact cross-shard endpoint stubs
function edgesTouchingShard(unitIds, dependencies) {
  const inShard = new Set(unitIds)
  return (dependencies || []).filter((d) => inShard.has(d.from) || inShard.has(d.to))
}

function renderDependencyEdges(edges) {
  if (edges.length === 0) return '(none)'
  return edges.map((d) => `- \`${d.from}\` --(${d.type})--> \`${d.to}\``).join('\n')
}

// Pure: for every edge touching this shard, the OTHER endpoint (if it lives
// outside this shard) rendered as a compact stub — id + surface/mode/depth
// only, never that unit's own checks/Setup. Lets the planner know a foreign
// unit exists (e.g. "the producer of my fixture") without pulling in its
// whole shard.
function renderCrossShardStubs(unitIds, edges, unitById) {
  const inShard = new Set(unitIds)
  const foreignIds = [...new Set(edges.flatMap((d) => [d.from, d.to]).filter((id) => !inShard.has(id)))]
  if (foreignIds.length === 0) return '(none)'
  return foreignIds.map((id) => {
    const u = unitById.get(id)
    return u ? `- \`${id}\` (${u.surface}/${u.mode}, ${u.coverage_depth})` : `- \`${id}\` (unknown)`
  }).join('\n')
}

// ── Referenced fixtures / object entries / bindings ─────────────────────────
function referencedFixtureNames(unitIds, checks) {
  return [...new Set((checks || []).filter((c) => unitIds.includes(c.unit_id)).map((c) => c.fixture_name).filter(Boolean))]
}

function renderReferencedObjects(fixtureNames, objects) {
  if (fixtureNames.length === 0 || !objects) return '(none)'
  if (isSubObjectV1(objects)) {
    const model = parseMatrix(objects)
    const byName = new Map(Object.values(model.objectsById).map((o) => [o.name, o]))
    const rows = fixtureNames.map((name) => byName.get(name)).filter(Boolean)
      .map((o) => `- \`${o.id}\` ${o.name} (${o.type})`)
    return rows.length > 0 ? rows.join('\n') : '(none)'
  }
  const byName = new Map([...(objects.strategy_objects || []), ...(objects.standalone_files || [])].map((o) => [o.name, o]))
  const rows = fixtureNames.map((name) => byName.get(name)).filter(Boolean)
    .map((o) => `- ${o.name} (${o.object_type || 'file'}${o.target_path || o.target_location ? `, ${o.target_path || o.target_location}` : ''})`)
  return rows.length > 0 ? rows.join('\n') : '(none)'
}

function renderReferencedBindings(scenarioIds, objects) {
  const scenarioSet = new Set(scenarioIds)
  const bindings = (objects?.iteration_fixture_bindings || []).filter((b) => scenarioSet.has(b.source_scenario_id))
  if (bindings.length === 0) return '(none)'
  return bindings.map((b) => `- ${b.source_scenario_id}: ${b.dimension} = ${b.value} → ${b.fixture_name}`).join('\n')
}

// ── Environment (compact — role/slot names only, same shape testPlanBuilder
// uses for its LLM-context env block; no full manifest reproduced here) ────
function renderEnvironment(envInfo) {
  if (!envInfo?.envs) {
    return `- URL: ${envInfo?.url ?? ''}\n- User: ${envInfo?.user ?? ''}\n- Project: ${envInfo?.project ?? ''}`
  }
  const rows = ROLES.map((role) => {
    const roleEnv = envInfo.envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    return `| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`
  })
  return `| Role | URL slots | User slots |\n| --- | --- | --- |\n${rows.join('\n')}`
}

/**
 * Pure: build the complete planner prompt for ONE progress shard. `shard` is
 * `{ id, family, unit_ids }` (the shard descriptor's identity + the unit ids
 * this dispatch may edit — a rewrite dispatch may pass a NARROWER subset than
 * the shard's full membership). `manifest` is the coverage_execution_manifest
 * (Task 3 shape); `parsedPlan` the parsed source QA plan; `objects` the
 * objects_to_create aggregate (legacy or sub-object-v1, or null); `envInfo`
 * the same shape testPlanBuilder.mjs's builders take.
 *
 * Throws `SHARD_PROMPT_TOO_LARGE` rather than silently truncating when the
 * rendered prompt exceeds the hard 64 KiB planner-prompt ceiling — a shard
 * this large is a policy/authoring defect to surface, not paper over.
 *
 * @param {{ shard: { id: string, family: string, unit_ids: string[] }, manifest: object, parsedPlan: object, objects: object|null, envInfo: object }} args
 * @returns {string}
 */
export function buildShardContext({ shard, manifest, parsedPlan, objects, envInfo }) {
  const unitIds = shard.unit_ids || []
  const unitById = unitIndex(manifest)
  const scenarioIds = scenarioIdsForUnits(unitIds, unitById)
  const edges = edgesTouchingShard(unitIds, manifest.dependencies)
  const fixtureNames = referencedFixtureNames(unitIds, manifest.checks)

  const prompt = `You are editing ONE shard ("${shard.id}") of a larger coverage-contract v2 test plan. The file you were given (see the task's output path) is pre-seeded with this shard's current content — edit it IN PLACE. Do not rewrite it from scratch and do not touch any file other than the one you were given.

## Your Units (shard "${shard.id}")

${renderShardUnits(unitIds, manifest, unitById)}

## Referenced Scenarios

${renderReferencedScenarios(scenarioIds, parsedPlan)}

## Dependency Edges Touching This Shard

${renderDependencyEdges(edges)}

## Cross-Shard Endpoints (context only — not editable here)

${renderCrossShardStubs(unitIds, edges, unitById)}

## Referenced Fixtures / Objects

${renderReferencedObjects(fixtureNames, objects)}

## Referenced Fixture Bindings

${renderReferencedBindings(scenarioIds, objects)}

## Environment

${renderEnvironment(envInfo)}

## MANDATORY RULES

1. Edit ONLY the \`**Setup:**\` and \`**Notes:**\` fields of the units above, in place.
2. Never add, remove, or rename a \`<!-- unit: ... -->\` anchor, a \`###\` heading, or any \`## \` section heading. Never add a new heading of your own — **the one exception is the \`## Usage\` section below, which is required, not optional.**
3. Never change \`**Status:**\`, \`**Coverage depth:**\`, \`**Fixture:**\`, \`**Depends on:**\`, or any \`**Checks:**\` line — those are manifest-owned and immutable here; only their checkbox glyph changes later, during execution.
4. Write Setup as natural-language browser instructions, replacing the placeholder step — never CLI syntax.
5. Write to the exact file path you were given in the task — it already exists (pre-seeded); never create a new file and never write to the canonical test_progress/ directory directly.

${USAGE_REPORTING_INSTRUCTION}
`
  const bytes = byteLength(prompt)
  if (bytes > HARD_SHARD_PROMPT_CEILING_BYTES) {
    throw new ShardContextError(SHARD_PROMPT_TOO_LARGE,
      `shard "${shard.id}" prompt is ${bytes} bytes — over the ${HARD_SHARD_PROMPT_CEILING_BYTES}-byte hard planner-prompt ceiling`,
      { shardId: shard.id, bytes, ceilingBytes: HARD_SHARD_PROMPT_CEILING_BYTES })
  }
  return prompt
}
