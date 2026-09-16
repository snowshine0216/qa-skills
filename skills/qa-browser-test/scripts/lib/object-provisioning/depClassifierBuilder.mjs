// Pure: build subagent prompt and spawn manifest for Stage 2 (dependency classification).
//
// The qa-dep-classifier subagent reads the QA plan and writes its raw output to a staging
// file (Task 8, run-dir-sharding — see classifierPromotion.mjs's classifierStagingOutputPath);
// it never writes the legacy root objects_to_create.json. The pipeline promotes that staged
// output into the canonical objects_to_create/ store on resume. Stage 2 itself does NOT
// halt — pipeline continues to Stage 2.5 immediately after.

import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { buildInventorySeedBlock } from '../../../../../lib/inventorySeedBlock.mjs'
import { classifierStagingOutputPath } from './classifierPromotion.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'

const ROLES = ['library', 'webstation', 'bi_web']
// Shared verbatim across both prompts (from-scratch Rules + audit Constraints) so the
// two modes can never drift on the completeness contract enforced by fixtureCoverage.mjs.
// Finding 5 (review round 1): this per-run injected sentence used to say "do not invent
// a fixture or defer a value to a human", contradicting the rewritten qa-dep-classifier
// agent-md contract (which binds a route only when authorability is verified, else emits
// `feasibility: "unverified"` + `remediation`). Aligned to match, kept short.
const BINDING_RULE = 'Every `Iterates:` member declared in the plan MUST appear in exactly one surface-blind binding — ALWAYS emit that one; it is the fallback every surface relies on. Bind a route only when authorability is verified — otherwise still emit the binding, marking its fixture `feasibility: "unverified"` with a `remediation` note. A member MAY carry ADDITIONAL bindings that each set an optional `surface` to override the fallback for that one surface (e.g. a dashboard fixture for `Library-Dashboard-ModernGridViz` while the surface-blind binding keeps serving report units) — a fixture must be usable ON the surface of the unit that binds it: a report is NOT a dataset of a dashboard. A `surface` must exactly match a surface in that scenario\'s `Applies to:` matrix, and at most one binding may exist per (member, surface). Bind by base alias only; never emit per-scenario copies or aliases containing `__x` — Stage 2.7 mints exclusive clones for mutating scenarios automatically.'

// Task 7 (fix A3 part 2): a scenario with NO `Iterates:` declaration still has ordinary
// Given/When/Then steps that need a fixture for setup sometimes. Unlike iteration
// bindings, this is OPTIONAL — never invent one for a scenario that genuinely needs no
// fixture, and never bind a scenario that DOES declare Iterates (that scenario gets
// iteration checks, not acceptance checks, so a binding for it would be inert).
const ACCEPTANCE_BINDING_RULE = 'A scenario with NO `Iterates:` declaration may still need a fixture for its Given/When/Then steps — for such a scenario, add an entry to the top-level `acceptance_fixture_bindings[]` array: `{ "source_scenario_id", "fixture_name", "surface"? }` (same optional surface-scoping precedence as `iteration_fixture_bindings`). This is OPTIONAL, not required: leave a zero-iteration scenario with no fixture need entirely unbound (no entry) rather than inventing one. NEVER add an acceptance binding for a scenario that declares `Iterates:` — that scenario is covered by iteration checks, not acceptance checks, so an acceptance binding for it would never resolve.'

// Pure: the from-scratch prompt's JSON schema example, built from a plain object (rather
// than hand-typed JSON text) so it stays trivially in sync with real objects_to_create.json
// shape. Rendered via JSON.stringify — same field names/order/formatting as hand-written.
function renderFromScratchExample(issueKey) {
  return JSON.stringify({
    standalone_files: [{
      name: 'test_prompt_3col.csv', target_path: 'test-data/test_prompt_3col.csv', format: 'csv',
      creation_spec: { columns: ['year', 'month', 'day'], rows: [['2024', '01', '01']] },
      when_to_use: 'Scenarios 12 and 14 import this to test 3-column prompt values.',
      scenarios: ['scenario-12', 'scenario-14'], covers_iterates: [], created: false, source: 'derived_from_plan',
    }],
    strategy_objects: [{
      name: 'QA-AttrQual-Category-Report', object_type: 'report', target_location: `/Shared Reports/${issueKey}/`,
      when_to_use: 'Report fixture used by scenarios 08, 10 on report surfaces.',
      creation_steps: 'Create report with category attribute grid.',
      scenarios: ['scenario-08', 'scenario-10'], creation_profile: 'admin-shared', env_info: {},
      covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String', 'Char'] }],
      created: false, source: 'derived_from_plan',
    }, {
      name: 'QA-AttrQual-Category-Dashboard', object_type: 'dashboard', target_location: `/Shared Reports/${issueKey}/`,
      when_to_use: 'Prompted dossier used by scenarios 08, 10 for category attribute import.',
      creation_steps: 'Create dashboard with category attribute import grid.',
      scenarios: ['scenario-08', 'scenario-10'], creation_profile: 'admin-shared', env_info: {},
      covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String', 'Char'] }],
      created: false, source: 'derived_from_plan',
    }],
    iteration_fixture_bindings: [
      { source_scenario_id: 'scenario-08', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-AttrQual-Category-Report' },
      // Optional `surface` scopes a binding to one surface and wins over the surface-blind
      // entry above; omit it when one fixture serves every surface.
      { source_scenario_id: 'scenario-08', dimension: 'metric-data-type', value: 'Date', surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'QA-AttrQual-Category-Dashboard' },
    ],
    // OPTIONAL — only for scenarios with NO Iterates: declaration (scenario-12 here
    // imports test_prompt_3col.csv but declares no Iterates:). Omit a scenario entirely
    // rather than inventing a fixture it does not need.
    acceptance_fixture_bindings: [
      { source_scenario_id: 'scenario-12', fixture_name: 'test_prompt_3col.csv' },
    ],
  }, null, 2)
}

function formatEnvPoolHint(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const lines = ['## Environment Pool (for dependency inference)', '']
  let anyRole = false
  for (const role of ROLES) {
    const roleEnv = envs[role]
    if (!roleEnv || (Object.keys(roleEnv.urls || {}).length === 0 && Object.keys(roleEnv.users || {}).length === 0)) continue
    anyRole = true
    const urlSlots = Object.keys(roleEnv.urls || {}).join(', ') || '(none)'
    const userSlots = Object.keys(roleEnv.users || {}).join(', ') || '(none)'
    lines.push(`- \`${role}\` — URLs: ${urlSlots}; Users: ${userSlots}`)
  }
  if (!anyRole) return ''
  lines.push('')
  lines.push('Use the roles above to set `target_location` for strategy objects (e.g. webstation implies admin-modeling location).')
  lines.push('')
  return lines.join('\n')
}

export function buildDepClassifierPrompt(qaPlanText, issueKey, runDir, opts = {}, envInfo = null, seed = null) {
  const { strategyTestRunDir, inventoryMatches = [] } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildDepClassifierPrompt: opts.strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const outputFile = classifierStagingOutputPath(runDir)
  const envSection = formatEnvPoolHint(envInfo)
  // Existing reusable objects (from strategy-object-inventory). Empty -> '' (no-op).
  const inventoryBlock = buildInventorySeedBlock(inventoryMatches)

  if (seed) {
    return buildAuditPrompt({ qaPlanText, issueKey, runDir, outputFile, preamble, envSection, seed }) + inventoryBlock
  }

  return `You are a QA dependency classifier. Read the QA plan below and identify every file or object that must exist before test execution can begin.

${preamble}

## QA Plan

${qaPlanText}

${envSection}## Task

Analyze the QA plan above and produce a JSON file listing every dependency needed:

1. **Standalone files** — CSV, Excel, text, or other files that test scenarios import or upload. Name them descriptively (e.g., \`test_prompt_3col.csv\`, \`monthly_data_2024.xlsx\`) using kebab-case or snake_case with the correct extension, inferring the content structure from the scenario steps.

2. **Strategy objects** — Platform objects that must exist in the test environment (dashboards, reports, dossiers, prompts, etc.). Name them with a clear prefix and PascalCase (e.g., \`QA-AttrQual-Category-Dashboard\`); leave \`env_info: {}\` (environment details are collected later); fill in \`creation_profile\` with a short descriptive kebab-case name — reuse the same profile for objects that share creation context, or \`"default"\` if unsure.

## Rules

- Only include items that scenarios actually need. Do not invent extras.
- Each entry must list which \`scenarios\` consume it (use the scenario IDs from the plan, e.g. "scenario-01").
- \`target_path\` for files is relative to the run directory, always under \`test-data/\`.
- \`created\` is always \`false\` by default.
- Empty arrays (\`standalone_files: []\` or \`strategy_objects: []\`) are valid.
- Names must be meaningful identifiers, not generic placeholders like "test_file_1".
- ${BINDING_RULE}
- ${ACCEPTANCE_BINDING_RULE}

## Output Format

Write ONLY valid JSON to the output file. No markdown fences, no commentary. Example structure:

\`\`\`json
${renderFromScratchExample(issueKey)}
\`\`\`

Every entry must include \`"source": "derived_from_plan"\`.

\`covers_iterates\` lists the exact \`(dimension, value)\` members a file or strategy object provides fixture coverage for — read each scenario's \`Iterates:\` declaration lines to find them (\`[]\` if none). Then, for every exact \`(source_scenario_id, dimension, value)\` member declared anywhere in the plan, add exactly one surface-blind entry to the top-level \`iteration_fixture_bindings[]\` naming the fixture that covers it — one fixture may be named in many bindings (covering many values and/or scenarios). A binding may additionally carry an optional \`"surface"\` to override the surface-blind entry for that one surface; add one when a member's scenario runs on a surface the surface-blind fixture cannot serve (a report fixture is NOT a dataset of a dashboard, so a dashboard unit needs its own dashboard fixture). At most one binding per \`(source_scenario_id, dimension, value, surface)\`.

The top-level \`acceptance_fixture_bindings[]\` array is OPTIONAL and covers the opposite case: a scenario with NO \`Iterates:\` declaration at all. Add an entry \`{ "source_scenario_id", "fixture_name", "surface"? }\` only when that zero-iteration scenario genuinely needs a fixture for its Given/When/Then steps — leave it unbound (no entry) otherwise, and never add one for a scenario that DOES declare \`Iterates:\`.

Write your output to ${outputFile}. The directory already exists; do not create it.
` + inventoryBlock
}

function buildAuditPrompt({ qaPlanText, issueKey, runDir, outputFile, preamble, envSection, seed }) {
  const seedJson = JSON.stringify({
    strategy_objects: seed.strategy_objects,
    standalone_files: seed.standalone_files,
    typed_index: seed.typed_index,
    seed_metadata: seed.seed_metadata,
  }, null, 2)

  return `You are a QA dependency classifier in **audit-and-enrich** mode. A hand-authored seed file has already been provided. Your job is to (1) keep every seed entry, (2) enrich each entry with planner-required fields when missing, and (3) append objects the QA plan requires but the seed lacks.

${preamble}

## QA Plan

${qaPlanText}

${envSection}## Seed

The following normalized seed was produced from the user's input. Every entry MUST appear in your output by exact \`name\`.

\`\`\`json
${seedJson}
\`\`\`

## Task

For each seed entry whose \`source\` is \`"seed"\`:

1. Keep \`name\`, \`object_type\`, \`created\`, \`creation_steps\`, \`typed_payload\`, \`source\` unchanged.
2. Fill in any of these planner-required fields that are missing on the seed entry:
   - \`scenarios[]\`: array of scenario IDs from the QA plan whose steps **explicitly** reference this object's name (or unambiguous purpose). Conservative — empty array is acceptable.
   - \`target_location\`: default \`/Shared Reports/${issueKey}/\` for \`dashboard\`/\`document\`; \`/Personal/<owner>/\` for \`personal_view\` (read \`typed_payload.owner\`); omit for \`user\`.
   - \`creation_profile\`: default \`"admin"\` for shared content, \`"<owner>"\` for personal views, \`"default"\` if uncertain — kebab-case.
   - \`when_to_use\`: one sentence derived from \`typed_payload.purpose\` (if any) combined with the consuming scenarios.
   - \`env_info\`: must remain \`{}\`.
   - \`covers_iterates[]\`: the exact \`(dimension, value)\` Iterates members this entry provides fixture coverage for (\`[]\` if none).

3. Append a new \`strategy_objects[]\` (or \`standalone_files[]\`) entry with \`source: "audit_inferred"\` for each object required by the QA plan but absent from the seed. Fill the same fields as above, including \`covers_iterates[]\`.

4. Populate the top-level \`iteration_fixture_bindings[]\` (seed and audit-inferred entries together): for every exact \`(source_scenario_id, dimension, value)\` member declared anywhere in the plan's \`Iterates:\` lines, add exactly one binding \`{ "source_scenario_id", "dimension", "value", "fixture_name" }\` naming the covering entry — one \`fixture_name\` may appear in many bindings. Add an optional \`"surface"\` to a binding only to override that surface-blind entry for one surface whose fixture must differ (e.g. a dashboard unit cannot use a report fixture); at most one binding per \`(source_scenario_id, dimension, value, surface)\`.

5. Optionally populate the top-level \`acceptance_fixture_bindings[]\` for scenarios that declare NO \`Iterates:\` at all: add \`{ "source_scenario_id", "fixture_name", "surface"? }\` only for a zero-iteration scenario that genuinely needs a fixture for its Given/When/Then steps. Leave a zero-iteration scenario unbound (no entry) when it needs none, and never add one for a scenario that DOES declare \`Iterates:\`.

## Constraints (HARD RULES)

- **Never drop a seed entry.** Every name in the seed must appear in your output.
- Do not rename, do not merge two seed entries.
- Do not reclassify a seed entry's \`object_type\`.
- Re-emit the seed's \`seed_metadata\` block unchanged at the top level of your output.
- Audit-inferred entries get \`source: "audit_inferred"\` — no other entries do.
- ${BINDING_RULE}
- ${ACCEPTANCE_BINDING_RULE}
- Write ONLY valid JSON to the output file. No markdown wrapping, no commentary.
- The directory already exists; do not create it.

## Output Schema (top-level)

\`standalone_files\`, \`strategy_objects\`, \`iteration_fixture_bindings\` (e.g. \`{ "source_scenario_id": "scenario-08", "dimension": "metric-data-type", "value": "Date", "fixture_name": "QA-AttrQual-Category-Dashboard" }\`), optionally \`acceptance_fixture_bindings\` (e.g. \`{ "source_scenario_id": "scenario-12", "fixture_name": "test_prompt_3col.csv" }\`), and \`seed_metadata\` (unchanged from seed).

Write your output to ${outputFile}.
`
}

export function buildDepClassifierManifest(runDir, prompt) {
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-dep-classifier',
        args: {
          label: 'dep-classifier',
          task: prompt,
          output_file: classifierStagingOutputPath(runDir),
          output_format: 'json',
        },
      }),
    ],
  }
}
