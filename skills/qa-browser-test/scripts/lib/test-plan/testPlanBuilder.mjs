// Pure: build subagent prompt and spawn manifest for Stage 4 (test plan creation).
//
// The qa-test-planner subagent reads objects_to_create.json and writes test_progress.md
// with deterministic section anchors so Stages 6 and 7 can update it in place.
//
// Multi-env (2026-04): when envInfo.envs is present, the planner is told to pin every
// scenario to specific `(role, url_slot, user_slot)` triples via `{role.slot.url}` /
// `{role.slot.user}` placeholders, and to emit an `## Environment Pool` table at the top.

import { join } from 'node:path'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { isSubObjectV1, parseMatrix } from './subObjectV1.mjs'
import { expandMatrix } from './matrixExpansion.mjs'
import { resolveCommonSetupRefs } from './commonSetup.mjs'

const ROLES = ['library', 'webstation', 'bi_web']

// Pure: render a scenario's `Applies to:` matrix, expanded into per-surface
// execution units, as context lines. Returns '' for scenarios with no matrix
// (expandMatrix's single default unit has surface: null) — additive, no change
// to legacy scenario summaries.
function formatExecutionUnitsLine(scenario) {
  const units = expandMatrix(scenario)
  if (units.length === 1 && units[0].surface === null) return ''
  const rows = units.map((u) => `  - ${u.surface}/${u.mode} → ${u.execution}`).join('\n')
  return `\nExecution units (Applies to: matrix, expanded):\n${rows}`
}

// Pure: render unresolved Common Setup reference warnings (Task 2.2b — no
// silent degrade: an unknown `From Common Setup CS-N` ref keeps its step
// verbatim in the Steps list above AND must surface here, visibly, so the
// planner and reviewers see it instead of silently losing the reference).
function formatCommonSetupWarnings(warnings) {
  if (!warnings || warnings.length === 0) return ''
  const lines = warnings
    .map((w) => `  ⚠️ Unresolved Common Setup reference ${w.ref} — step kept verbatim: "${w.action}"`)
    .join('\n')
  return `\n${lines}`
}

// Pure: format scenario summary for the prompt. Common Setup refs
// (`From Common Setup CS-1 …`) are resolved to their concrete steps here —
// at expansion time, before the prompt template renders — so the
// qa-test-planner subagent never sees an unresolved reference (Task 2.2b).
function formatScenarioSummary(scenario, commonSetupBlocks) {
  const { steps, warnings } = resolveCommonSetupRefs(scenario.steps, commonSetupBlocks)
  const stepsText = steps
    .map((s, i) => `  ${i + 1}. ${s.action}${s.expected ? ` → ${s.expected}` : ''}`)
    .join('\n')
  return `### ${scenario.id}: ${scenario.title} (${scenario.priority})
Category: ${scenario.category} > ${scenario.subcategory}
Steps:
${stepsText}${formatCommonSetupWarnings(warnings)}${formatExecutionUnitsLine(scenario)}`
}

// Pure: collect every manual execution unit across all scenarios (ADR 0015 /
// CONTEXT.md "Manual execution unit") — one row per {scenario, surface, mode}
// whose platform is outside the browser-executable allowlist.
function collectManualUnits(scenarios) {
  return scenarios.flatMap((scenario) => expandMatrix(scenario)
    .filter((unit) => unit.execution === 'manual')
    .map((unit) => ({ scenarioId: scenario.id, scenarioTitle: scenario.title, surface: unit.surface, mode: unit.mode })))
}

// Pure: render the `## Manual Execution` section for test_progress.md. Always
// present (mirrors the Standalone Files / Strategy Objects empty-state
// pattern) so manual units are visible and counted even when there are none.
// These rows are deliberately NOT `### scenario-NN` blocks — the planner must
// never dispatch them to a browser lane (spec §3, CONTEXT.md "Manual execution unit").
function formatManualExecutionSection(scenarios) {
  const rows = collectManualUnits(scenarios)
  if (rows.length === 0) return '## Manual Execution\n\n(none)\n'
  const tableRows = rows.map((r) => `| ${r.scenarioId} — ${r.scenarioTitle} | ${r.surface} | ${r.mode} | execution: manual |`)
  const note = '*These units are outside the browser-executable platform allowlist. They are ' +
    'visible and counted in coverage accounting but must never be written as `### scenario-NN` ' +
    'entries or dispatched to a browser lane — they are tested manually.*'
  return ['## Manual Execution', '', '| Scenario | Surface | Mode | Execution |', '| --- | --- | --- | --- |',
    ...tableRows, '', note].join('\n')
}

// Pure: format a matrix (sub-object-v1) objects_to_create as a DB1 build inventory.
function formatMatrixInventory(objectsToCreate) {
  const model = parseMatrix(objectsToCreate)
  const lines = ['## DB1 Build Inventory', '',
    `Single dashboard **${model.dashboard.name}** (id ${model.dashboard.id}) at ${model.dashboard.target_location}. ` +
    `All objects below are nested inside it via \`parent\`. Build per page in chapter→page order.`, '']
  for (const ch of model.chaptersInOrder) {
    lines.push(`### Chapter ${ch.n} — ${ch.name} (${ch.scope})`)
    for (const pid of ch.pages) {
      const page = model.pages.find((p) => p.id === pid)
      lines.push(`- **Page ${page.id}** — ${page.label} (${page.placement} · ${page.layout}); operations: ${page.operations.join(', ')}`)
      for (const oid of page.objectIds) {
        const o = model.objectsById[oid]
        const rel = o.targets?.length ? ` → targets ${o.targets.join(', ')}`
          : o.members?.length ? ` → members ${o.members.join(', ')}` : ''
        lines.push(`  - \`${o.id}\` ${o.name} (${o.type}${o.kind ? `/${o.kind}` : ''}, parent ${o.parent ?? '(none)'}, ${o.status})${rel}`)
      }
    }
    lines.push('')
  }
  return lines.join('\n')
}

// Pure: format objects_to_create.json as a context block for the planner prompt
function formatObjectsContext(objectsToCreate) {
  if (!objectsToCreate) return ''
  if (isSubObjectV1(objectsToCreate)) return formatMatrixInventory(objectsToCreate)

  const prefix = (e) => (e.source === 'audit_inferred' ? '🆕' : '')
  const lines = ['## Dependencies (from objects_to_create.json)', '']
  const files = objectsToCreate.standalone_files || []
  const objects = objectsToCreate.strategy_objects || []

  if (files.length === 0 && objects.length === 0) {
    lines.push('No dependencies identified. The Prerequisites section should show (none) for both tables.')
    return lines.join('\n')
  }

  if (files.length > 0) {
    lines.push('### Standalone Files')
    lines.push('| Name | Path | When to Use | Origin |')
    lines.push('| --- | --- | --- | --- |')
    for (const f of files) {
      lines.push(`| ${f.name} | ${f.target_path} | ${f.when_to_use} | ${prefix(f)} |`)
    }
    lines.push('')
  }

  if (objects.length > 0) {
    lines.push('### Strategy Objects')
    lines.push('| Name | Type | When to Use | Origin |')
    lines.push('| --- | --- | --- | --- |')
    for (const o of objects) {
      lines.push(`| ${o.name} | ${o.object_type} | ${o.when_to_use} | ${prefix(o)} |`)
    }
    lines.push('')
  }

  return lines.join('\n')
}

// Pure: build the Environment Pool context block for the planner.
// Returns '' for legacy (flat url/user) inputs; returns a formatted block for multi-env.
function formatEnvPoolContext(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) {
      tableRows.push(`| ${role} | (not configured) | (not configured) |`)
      continue
    }
    tableRows.push(`| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`)
  }

  const detailLines = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    if (!roleEnv || (Object.keys(roleEnv.urls || {}).length === 0 && Object.keys(roleEnv.users || {}).length === 0)) continue
    detailLines.push(`- **${role}**`)
    for (const [name, url] of Object.entries(roleEnv.urls || {})) {
      detailLines.push(`  - \`${role}.${name}.url\` → ${url}`)
    }
    for (const [name, slot] of Object.entries(roleEnv.users || {})) {
      detailLines.push(`  - \`${role}.${name}.user\` → ${slot.user}`)
    }
  }

  return `## Environment Pool

The following environments are configured for this run. Every scenario step that touches a URL or a user MUST cite a slot by name via \`{role.slot.url}\` / \`{role.slot.user}\` — never hard-code or paraphrase.

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}

Slot details:
${detailLines.join('\n') || '- (no slots configured)'}
`
}

// Pure: build the planner-output `## Environment Pool` block for test_progress.md.
// Differs from the context block by omitting slot values (the table is the source of truth;
// actual URLs/users live in environment.json).
function formatOutputEnvPoolTable(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) {
      tableRows.push(`| ${role} | (not configured) | (not configured) |`)
      continue
    }
    tableRows.push(`| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`)
  }
  return `## Environment Pool

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}

*Slot values live in \`environment.json\`. Scenarios reference them below via \`{role.slot.url}\` / \`{role.slot.user}\`.*
`
}

// Pure: render the legacy single-URL Environment block (used when envs is absent).
function formatLegacyEnvBlock(envInfo) {
  return `## Environment

- URL: ${envInfo?.url ?? ''}
- User: ${envInfo?.user ?? ''}
- Project: ${envInfo?.project ?? ''}
`
}

// Pure: render a scenario template block for the MANDATORY RULES section.
function scenarioTemplate(envInfo) {
  if (envInfo?.envs) {
    return `<!-- sid: scenario-01 -->
### scenario-01 — <title> (P1)
**Status:** ⏳ Pending
**Uses:**
- <role>.<url_slot> + <role>.<user_slot>    (short rationale)

**Steps:**
1. [ ] <instruction referencing {role.slot.url} / {role.slot.user}>
2. [ ] ...

**Expected:** <expected result>
**Notes:** (populated during execution)`
  }
  return `<!-- sid: scenario-01 -->
### scenario-01 — <title> (P1)
**Status:** ⏳ Pending
**Uses:** <comma-separated names from objects_to_create.json>

**Steps:**
1. [ ] <natural language instruction>
2. [ ] ...

**Expected:** <expected result>
**Notes:** (populated during execution)`
}

// Pure: build the mandatory-rule text about env slot references.
function envSlotRule(envInfo) {
  if (!envInfo?.envs) {
    return '7. The **Uses:** line after each **Status:** lists which prerequisite names that scenario needs.'
  }
  return `7. The **Uses:** block after each **Status:** lists every \`(role, url_slot, user_slot)\` pair that scenario touches.
   - One bullet per triple: \`- <role>.<url_slot> + <role>.<user_slot>    (reason)\`.
   - Every step that opens a URL must use \`{role.slot.url}\` placeholder (e.g. \`{library.default.url}\`).
   - Every step that logs in as a specific user must use \`{role.slot.user}\` placeholder (e.g. \`{library.admin.user}\`).
   - Never paraphrase ("the admin console", "the user") — always cite a slot by name.
   - If the plan requires an action against a role/slot that is NOT in the Environment Pool, set scenario status to ⛔ Blocked and note the missing slot in **Notes:**.`
}

// Pure: build the prerequisites template block for matrix (sub-object-v1) manifests.
// Replaces the two flat tables with a DB1 build inventory hint.
function matrixPrerequisitesTemplate() {
  return `## Prerequisites (from objects_to_create.json)

### DB1 Build Inventory
(Copy from the ## DB1 Build Inventory context above, grouped by chapter → page.
Each row: object id, name, type/kind, parent, status.)`
}

// Pure: build the prerequisites template block for legacy manifests.
function legacyPrerequisitesTemplate() {
  return `## Prerequisites (from objects_to_create.json)

### Standalone Files
| Name | Path | Created |
| --- | --- | --- |
| <name> | <target_path> | ⏳ |

### Strategy Objects
| Name | Type | Env | Created |
| --- | --- | --- | --- |
| <name> | <type> | (pending) | ⏳ |`
}

export function buildTestPlanPrompt(parsedPlan, envInfo, opts = {}, objectsToCreate = null, outputDir = '') {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildTestPlanPrompt: opts.strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })

  const scenarioSummaries = parsedPlan.scenarios.map((s) => formatScenarioSummary(s, parsedPlan.commonSetup)).join('\n\n')
  const scenarioCount = parsedPlan.scenarios.length
  const outputFile = outputDir ? join(outputDir, 'test_progress.md') : 'test_progress.md'

  const objectsSection = objectsToCreate ? `\n${formatObjectsContext(objectsToCreate)}\n` : ''
  const envBlock = envInfo?.envs ? formatEnvPoolContext(envInfo) : formatLegacyEnvBlock(envInfo)
  const projectLine = envInfo?.project ? `\n- Project: ${envInfo.project}` : ''
  const envPoolForOutput = formatOutputEnvPoolTable(envInfo)
  const outputPoolInsert = envPoolForOutput ? `\n\n${envPoolForOutput.trim()}\n` : ''
  const isMatrix = isSubObjectV1(objectsToCreate)
  const prerequisitesTemplate = isMatrix ? matrixPrerequisitesTemplate() : legacyPrerequisitesTemplate()
  const mandatoryPrereqRule = isMatrix
    ? `2. **Prerequisites section** must list the DB1 Build Inventory grouped by chapter → page from the context above.`
    : `2. **Prerequisites section** must list ALL items from the Dependencies section. If there are no dependencies, write:
   \`\`\`
   ### Standalone Files
   (none)

   ### Strategy Objects
   (none)
   \`\`\``
  const manualExecutionSection = formatManualExecutionSection(parsedPlan.scenarios)

  return `You are a QA test plan builder. Convert the QA plan below into a browser-executable test plan written as test_progress.md.

${preamble}

${envBlock}${projectLine ? projectLine + '\n' : ''}
## Browser Capabilities

The test executor can: navigate to any URL, click elements by visible text/role/CSS selector,
fill inputs, select dropdowns, take screenshots, take accessibility snapshots, wait for elements,
execute JavaScript, upload files, read cookies, press keyboard keys.

## QA Plan: ${parsedPlan.title}

${scenarioSummaries}
${objectsSection}## Instructions

Write test_progress.md with EXACTLY this structure (section anchors are load-bearing):

\`\`\`markdown
# Test Progress — ${envInfo?.project || 'ISSUE_KEY'}

## Status Summary
- Total: ${scenarioCount}
- Completed: 0
- Failed: 0
- Pending: ${scenarioCount}${outputPoolInsert}

${prerequisitesTemplate}

## Scenarios

${scenarioTemplate(envInfo)}

${manualExecutionSection}
\`\`\`

## MANDATORY RULES

1. **No vague references.** Every file/object mention in steps must use the EXACT name from the Dependencies section above (e.g., \`test_prompt_3col.csv\`, not "a CSV file").
${mandatoryPrereqRule}
3. **Section anchors** must be present and stable. The \`<!-- sid: scenario-NN -->\` comment placed immediately above each scenario header is the stable machine key — do not change its value once set. The \`### scenario-NN —\`, \`**Status:**\`, and \`| Name |\` patterns are also load-bearing and must not change format.
4. **Scenario count**: you MUST write exactly ${scenarioCount} scenario sections.
5. **Natural language steps**: write each step as a human instruction, not a CLI command.
6. **Manual Execution section** — copy the \`## Manual Execution\` block from the template above verbatim (unchanged) into your output. Its rows are non-browser-platform execution units (\`execution: manual\`, expanded from each scenario's \`Applies to:\` matrix — see "Execution units" under the scenarios above). They must NEVER be written as \`### scenario-NN\` dispatchable entries and must never be dispatched to a browser lane.
${envSlotRule(envInfo)}

Write your output to ${outputFile}. The directory already exists; do not create it.
`
}

// ── Task 4 — v2 Markdown projection (coverage-contract v2) ─────────────────
//
// Projects a Task-3 coverage_execution_manifest.json into a browser-executable
// test_progress.md prompt, keyed by execution_unit_id (never scenario-NN
// renumbering). Coexists with — never modifies — the v1 branch above.

// Pure: render the `**Depends on:**` line for one unit — every edge whose `to`
// is this unit, from the manifest's typed dependency graph (ADR 0024 decision 7).
function formatDependsOnLine(unitId, dependencies) {
  const deps = (dependencies || []).filter((d) => d.to === unitId)
  if (deps.length === 0) return '(none)'
  return deps.map((d) => `${d.from} (${d.type})`).join(', ')
}

// Pure: render the `**Fixture:**` line — the distinct fixture name(s) bound to
// this unit's checks. A unit with no bound fixture (e.g. a secondary canary with
// no dimension member) renders (none) rather than a blank line.
function formatFixtureLine(unitId, checks) {
  const names = [...new Set((checks || [])
    .filter((c) => c.unit_id === unitId)
    .map((c) => c.fixture_name)
    .filter(Boolean))]
  return names.length > 0 ? names.join(', ') : '(none)'
}

// Pure: render the `**Checks:**` list — one `- [ ] \`<check_id>\` ...` line per
// check belonging to this unit, so updateCheckBoxById (progressMdWriter.mjs) can
// later flip exactly one line by its check_id, never by position.
function formatChecksList(unitId, checks) {
  const unitChecks = (checks || []).filter((c) => c.unit_id === unitId)
  if (unitChecks.length === 0) return '(none)'
  return unitChecks
    .map((c) => `- [ ] \`${c.check_id}\` ${c.dimension} = ${c.value}${c.fixture_name ? ` (fixture: ${c.fixture_name})` : ''}`)
    .join('\n')
}

// Pure: render one execution-unit section, keyed by execution_unit_id.
function formatUnitSection(unit, manifest, scenarioTitleById) {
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

// Pure: render the `## Unsupported Execution Units` section — the v2 rename of
// v1's `## Manual Execution` (this section only; the v1 formatManualExecutionSection
// above is untouched and keeps its own heading for v1 runs).
function formatUnsupportedExecutionUnitsSection(manifest, scenarioTitleById) {
  const rows = (manifest.execution_units || []).filter((u) => u.kind === 'unsupported')
  if (rows.length === 0) return '## Unsupported Execution Units\n\n(none)\n'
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

/**
 * Pure: build the v2 test-plan prompt from a frozen (or unfrozen) coverage_execution_manifest.
 * Renders one section per browser execution unit, keyed by execution_unit_id, each carrying
 * its coverage depth, fixture binding, typed dependency, a Setup checkbox list, and a Checks
 * list where every line embeds its manifest check_id verbatim (non-negotiable identity — the
 * planner must never invent or renumber a check_id).
 *
 * @param {object} manifest   - coverage_execution_manifest (Task 3 shape)
 * @param {object} parsedPlan - parsed QA plan (used for its title only)
 * @param {object} envInfo    - same shape as buildTestPlanPrompt's envInfo
 * @param {{ strategyTestRunDir: string, outputDir?: string }} opts
 * @returns {string}
 */
export function buildTestPlanPromptV2(manifest, parsedPlan, envInfo, opts = {}) {
  const { strategyTestRunDir, outputDir = '' } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildTestPlanPromptV2: opts.strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })

  const scenarioTitleById = new Map((manifest.source_scenarios || []).map((s) => [s.id, s.title]))
  const browserUnits = (manifest.execution_units || []).filter((u) => u.kind === 'browser')
  const unitSections = browserUnits.map((u) => formatUnitSection(u, manifest, scenarioTitleById)).join('\n')
  const unsupportedSection = formatUnsupportedExecutionUnitsSection(manifest, scenarioTitleById)

  const envBlock = envInfo?.envs ? formatEnvPoolContext(envInfo) : formatLegacyEnvBlock(envInfo)
  const projectLine = envInfo?.project ? `\n- Project: ${envInfo.project}` : ''
  const envPoolForOutput = formatOutputEnvPoolTable(envInfo)
  const outputPoolInsert = envPoolForOutput ? `\n\n${envPoolForOutput.trim()}\n` : ''
  const outputFile = outputDir ? join(outputDir, 'test_progress.md') : 'test_progress.md'

  return `You are a QA test plan builder. Convert the coverage execution manifest below into a browser-executable test plan written as test_progress.md.

${preamble}

${envBlock}${projectLine ? projectLine + '\n' : ''}
## Browser Capabilities

The test executor can: navigate to any URL, click elements by visible text/role/CSS selector,
fill inputs, select dropdowns, take screenshots, take accessibility snapshots, wait for elements,
execute JavaScript, upload files, read cookies, press keyboard keys.

## QA Plan: ${parsedPlan?.title || ''}

## Coverage Execution Manifest (coverage_contract_version: 2)

Every execution unit and check below comes from the frozen manifest (content_hash
${manifest.content_hash ?? '(unfrozen)'}). Unit ids and check_ids are immutable identity —
copy them verbatim; never invent, renumber, or reorder them.

## Instructions

Write test_progress.md with EXACTLY this structure (section anchors are load-bearing):

\`\`\`markdown
# Test Progress — ${envInfo?.project || 'ISSUE_KEY'}

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: ${manifest.expected_counts?.browser_units ?? 0}
- Completed: 0
- Failed: 0
- Pending: ${manifest.expected_counts?.browser_units ?? 0}${outputPoolInsert}

${unsupportedSection}

## Scenarios

${unitSections}
\`\`\`

## MANDATORY RULES

1. **No vague references.** Every check line must keep the EXACT \`check_id\` from the manifest verbatim — never invented, renumbered, or reordered.
2. **Section anchors** must be present and stable. The \`<!-- unit: <execution_unit_id> -->\` comment placed immediately above each unit header is the stable machine key — do not change its value once set. The \`### <execution_unit_id> —\`, \`**Status:**\`, \`**Coverage depth:**\`, \`**Fixture:**\`, \`**Depends on:**\`, \`**Setup:**\`, and \`**Checks:**\` patterns are load-bearing and must not change format.
3. **Unit count**: you MUST write exactly ${browserUnits.length} unit sections (one per browser execution unit in the manifest).
4. **Natural language steps**: write each Setup step as a human instruction, not a CLI command.
5. **Unsupported Execution Units section** — copy the \`## Unsupported Execution Units\` block from the template above verbatim (unchanged) into your output. Its rows are non-browser-platform execution units (\`execution: manual\`). They must NEVER be written as unit sections and must never be dispatched to a browser lane.
6. **Checks are immutable** — never add, remove, or reorder a \`**Checks:**\` line; only its checkbox glyph changes during execution, driven by \`check_id\`.

Write your output to ${outputFile}. The directory already exists; do not create it.
`
}

/**
 * Pure: build the v2 REWRITE prompt — the manifest-aware counterpart to
 * `buildRewritePrompt` for a coverage-contract v2 run. A v2 rewrite must never lose
 * the manifest ground truth (execution-unit-ids/check_ids), so this reuses
 * `buildTestPlanPromptV2` verbatim for the base content — never a hand-rolled v1-shaped
 * summary — and prepends the same "## Previous Review Feedback" framing the v1
 * `buildRewritePrompt` appends, so the planner sees both the manifest AND why the
 * prior attempt was rejected.
 *
 * @param {object} manifest   - coverage_execution_manifest (Task 3 shape)
 * @param {object} parsedPlan - parsed QA plan (used for its title only)
 * @param {object} envInfo    - same shape as buildTestPlanPromptV2's envInfo
 * @param {string} feedback   - review/gate feedback markdown to fix
 * @param {{ strategyTestRunDir: string, outputDir?: string }} opts
 * @returns {string}
 */
export function buildRewritePromptV2(manifest, parsedPlan, envInfo, feedback, opts = {}) {
  const basePrompt = buildTestPlanPromptV2(manifest, parsedPlan, envInfo, opts)
  return `You are REWRITING a QA test plan that failed review. Fix the issues identified below.

## Previous Review Feedback

${feedback}

${basePrompt}`
}

export function buildTestPlanManifest(outputDir, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-test-planner',
          args: {
            label: 'test-plan-md',
            task: prompt,
            output_file: join(outputDir, 'test_progress.md'),
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}

// Pure: build a rewrite prompt that includes review feedback for re-generation.
export function buildRewritePrompt(parsedPlan, envInfo, feedback, opts = {}, objectsToCreate = null, outputDir = '') {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildRewritePrompt: opts.strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })

  const scenarioSummaries = parsedPlan.scenarios.map((s) => formatScenarioSummary(s, parsedPlan.commonSetup)).join('\n\n')
  const scenarioCount = parsedPlan.scenarios.length
  const outputFile = outputDir ? join(outputDir, 'test_progress.md') : 'test_progress.md'

  const objectsSection = objectsToCreate ? `\n${formatObjectsContext(objectsToCreate)}\n` : ''
  const envBlock = envInfo?.envs ? formatEnvPoolContext(envInfo) : formatLegacyEnvBlock(envInfo)
  const projectLine = envInfo?.project ? `\n- Project: ${envInfo.project}` : ''
  const manualExecutionSection = formatManualExecutionSection(parsedPlan.scenarios)

  return `You are REWRITING a QA test plan that failed review. Fix the issues identified below.

${preamble}

${envBlock}${projectLine ? projectLine + '\n' : ''}
## Browser Capabilities

The test executor can: navigate to any URL, click elements by visible text/role/CSS selector,
fill inputs, select dropdowns, take screenshots, take accessibility snapshots, wait for elements,
execute JavaScript, upload files, read cookies, press keyboard keys.

## QA Plan: ${parsedPlan.title}

${scenarioSummaries}
${objectsSection}## Previous Review Feedback

${feedback}

${manualExecutionSection}

## Instructions

Address every failing criterion from the review feedback above. You MUST write exactly ${scenarioCount} scenario sections.

Use the same test_progress.md structure as the original request. Every step that references a file/object must use the EXACT name from the Dependencies section. Copy the \`## Manual Execution\` block above verbatim — its rows (\`execution: manual\`) must never be written as \`### scenario-NN\` entries or dispatched to a browser lane.
${envInfo?.envs ? `\n${envSlotRule(envInfo)}\n` : ''}
Write your output to ${outputFile}. The directory already exists; do not create it.
`
}
