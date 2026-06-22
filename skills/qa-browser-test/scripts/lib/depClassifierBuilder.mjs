// Pure: build subagent prompt and spawn manifest for Stage 2 (dependency classification).
//
// The qa-dep-classifier subagent reads the QA plan and writes objects_to_create.json.
// It does NOT halt — pipeline continues to Stage 2.5 immediately after.

import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'
import { buildInventorySeedBlock } from '../../../../lib/inventorySeedBlock.mjs'

const ROLES = ['library', 'webstation', 'bi_web']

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
  const outputFile = join(runDir, 'objects_to_create.json')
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

1. **Standalone files** — CSV, Excel, text, or other files that test scenarios import or upload.
   - Name them descriptively (e.g., \`test_prompt_3col.csv\`, \`monthly_data_2024.xlsx\`).
   - Use kebab-case or snake_case filenames with the correct extension.
   - Infer the content structure from the scenario steps.

2. **Strategy objects** — Platform objects that must exist in the test environment (dashboards, reports, dossiers, prompts, etc.).
   - Name them with a clear prefix and PascalCase (e.g., \`QA-AttrQual-Category-Dashboard\`).
   - Leave \`env_info: {}\` — environment details will be collected later.
   - Fill in \`creation_profile\` with a short descriptive kebab-case name. Reuse the same profile for objects that share creation context. Use \`"default"\` if unsure.

## Rules

- Only include items that scenarios actually need. Do not invent extras.
- Each entry must list which \`scenarios\` consume it (use the scenario IDs from the plan, e.g. "scenario-01").
- \`target_path\` for files is relative to the run directory, always under \`test-data/\`.
- \`created\` is always \`false\` by default.
- Empty arrays (\`standalone_files: []\` or \`strategy_objects: []\`) are valid.
- Names must be meaningful identifiers, not generic placeholders like "test_file_1".

## Output Format

Write ONLY valid JSON to the output file. No markdown fences, no commentary. Example structure:

\`\`\`json
{
  "standalone_files": [
    {
      "name": "test_prompt_3col.csv",
      "target_path": "test-data/test_prompt_3col.csv",
      "format": "csv",
      "creation_spec": { "columns": ["year", "month", "day"], "rows": [["2024","01","01"]] },
      "when_to_use": "Scenarios 12 and 14 import this to test 3-column prompt values.",
      "scenarios": ["scenario-12", "scenario-14"],
      "created": false,
      "source": "derived_from_plan"
    }
  ],
  "strategy_objects": [
    {
      "name": "QA-AttrQual-Category-Dashboard",
      "object_type": "dashboard",
      "target_location": "/Shared Reports/${issueKey}/",
      "when_to_use": "Prompted dossier used by scenarios 08, 10 for category attribute import.",
      "creation_steps": "Create dashboard with category attribute import grid.",
      "scenarios": ["scenario-08", "scenario-10"],
      "creation_profile": "admin-shared",
      "env_info": {},
      "created": false,
      "source": "derived_from_plan"
    }
  ]
}
\`\`\`

Every entry must include \`"source": "derived_from_plan"\`.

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
   - \`target_location\`: default \`/Shared Reports/${issueKey}/\` for \`dashboard\`/\`document\`. \`/Personal/<owner>/\` for \`personal_view\` (read \`typed_payload.owner\`). Omit for \`user\`.
   - \`creation_profile\`: default \`"admin"\` for shared content; \`"<owner>"\` for personal views; \`"default"\` if uncertain. Use kebab-case.
   - \`when_to_use\`: one sentence derived from \`typed_payload.purpose\` (if any) combined with the consuming scenarios.
   - \`env_info\`: must remain \`{}\`.

For each object the QA plan requires that is NOT present in the seed by name:

3. Append a new \`strategy_objects[]\` (or \`standalone_files[]\`) entry with \`source: "audit_inferred"\`. These are objects required by the QA plan but absent from the seed. Fill the same fields as above.

## Constraints (HARD RULES)

- **Never drop a seed entry.** Every name in the seed must appear in your output.
- Do not rename, do not merge two seed entries.
- Do not reclassify a seed entry's \`object_type\`.
- Re-emit the seed's \`seed_metadata\` block unchanged at the top level of your output.
- Audit-inferred entries get \`source: "audit_inferred"\` — no other entries do.
- Write ONLY valid JSON to the output file. No markdown wrapping, no commentary.
- The directory already exists; do not create it.

## Output Schema (top-level)

\`\`\`json
{
  "standalone_files": [ ... ],
  "strategy_objects": [ ... ],
  "seed_metadata": { ... unchanged from seed ... }
}
\`\`\`

Write your output to ${outputFile}.
`
}

export function buildDepClassifierManifest(runDir, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-dep-classifier',
          args: {
            label: 'dep-classifier',
            task: prompt,
            output_file: join(runDir, 'objects_to_create.json'),
            output_format: 'json',
          },
        },
      },
    ],
  }
}
