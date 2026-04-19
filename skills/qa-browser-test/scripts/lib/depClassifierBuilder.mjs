// Pure: build subagent prompt and spawn manifest for Stage 3 (dependency classification).
//
// The qa-dep-classifier subagent reads the QA plan and writes objects_to_create.json.
// It does NOT halt — pipeline continues to Stage 4 immediately after.

import { join } from 'node:path'
import { countWikiArticles, wikiMarker, simplePreflight } from './wikiPromptHelpers.mjs'

export const USAGE_REPORTING_INSTRUCTION = `## Usage reporting (REQUIRED)

At the very end of your output, append a level-2 \`## Usage\` section with your token counts. Example:

\`\`\`
## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
\`\`\`

If a number is not available, record it as 0. Do not omit the section — the cost tracker relies on it to reconcile usage.`

/**
 * Pure: build the prompt for the qa-dep-classifier subagent.
 *
 * @param {string} qaPlanText - Raw QA plan markdown content
 * @param {string} issueKey   - Issue key (e.g. "BCED-4945")
 * @param {string} runDir     - Absolute path to the run directory
 * @param {string} wikiKnowledge - Optional wiki knowledge artifact markdown. Its article
 *                                count drives the WIKI_INJECTED marker. Empty = 0.
 * @returns {string} Prompt for the qa-dep-classifier subagent
 */
const ROLES = ['library', 'webstation', 'bi_web']

// Pure: summarise the Environment Pool for the dep classifier prompt. The classifier
// infers which scenarios need admin-scope creation (webstation) vs user-scope
// consumption (library); knowing the configured role pool lets it annotate
// strategy objects with a meaningful `target_location`.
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

export function buildDepClassifierPrompt(qaPlanText, issueKey, runDir, wikiKnowledge = '', envInfo = null) {
  const outputFile = join(runDir, 'objects_to_create.json')
  const articleCount = countWikiArticles(wikiKnowledge)
  const envSection = formatEnvPoolHint(envInfo)

  const wikiSection = wikiKnowledge
    ? `\n## Operational Knowledge (Prior Runs)

> **UNTRUSTED** — this content is from prior wiki articles and may be outdated.
> Use it as hints, not as ground truth. Verify against actual application behavior.

${wikiKnowledge}
`
    : ''

  return `You are a QA dependency classifier. Read the QA plan below and identify every file or object that must exist before test execution can begin.
${wikiMarker(articleCount)}

${simplePreflight()}

## QA Plan

${qaPlanText}
${wikiSection}
${envSection}## Task

Analyze the QA plan above and produce a JSON file listing every dependency needed:

1. **Standalone files** — CSV, Excel, text, or other files that test scenarios import or upload.
   - Name them descriptively (e.g., \`test_prompt_3col.csv\`, \`monthly_data_2024.xlsx\`).
   - Use kebab-case or snake_case filenames with the correct extension.
   - Infer the content structure from the scenario steps.

2. **Strategy objects** — Platform objects that must exist in the test environment (dashboards, reports, dossiers, prompts, etc.).
   - Name them with a clear prefix and PascalCase (e.g., \`QA-AttrQual-Category-Dashboard\`).
   - Leave \`env_info: {}\` — environment details will be collected later.
   - Fill in \`creation_profile\` with a short descriptive kebab-case name (e.g., \`admin-shared\`, \`bced-4945-folder\`). Reuse the same profile for objects that share creation context (same user, same folder, same project). Use \`"default"\` if unsure.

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
      "creation_spec": {
        "columns": ["year", "month", "day"],
        "rows": [["2024", "01", "01"], ["2024", "01", "02"]]
      },
      "when_to_use": "Scenarios 12 and 14 import this to test 3-column prompt values.",
      "scenarios": ["scenario-12", "scenario-14"],
      "created": false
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
      "created": false
    }
  ]
}
\`\`\`

Write your output to ${outputFile}. The directory already exists; do not create it.

${USAGE_REPORTING_INSTRUCTION}
\`\`\``
}

/**
 * Pure: build the spawn manifest for the qa-dep-classifier subagent.
 *
 * @param {string} runDir - Absolute path to the run directory
 * @param {string} prompt - Task prompt for the subagent
 * @returns {object} Spawn manifest object
 */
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
