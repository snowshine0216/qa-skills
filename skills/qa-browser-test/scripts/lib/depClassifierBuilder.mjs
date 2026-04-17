// Pure: build subagent prompt and spawn manifest for Stage 3 (dependency classification).
//
// The qa-dep-classifier subagent reads the QA plan and writes objects_to_create.json.
// It does NOT halt — pipeline continues to Stage 4 immediately after.

import { join } from 'node:path'
import { wikiMarker, simplePreflight } from './wikiPromptHelpers.mjs'

/**
 * Pure: build the prompt for the qa-dep-classifier subagent.
 *
 * @param {string} qaPlanText - Raw QA plan markdown content
 * @param {string} issueKey   - Issue key (e.g. "BCED-4945")
 * @param {string} runDir     - Absolute path to the run directory
 * @returns {string} Prompt for the qa-dep-classifier subagent
 */
export function buildDepClassifierPrompt(qaPlanText, issueKey, runDir) {
  const outputFile = join(runDir, 'objects_to_create.json')

  return `You are a QA dependency classifier. Read the QA plan below and identify every file or object that must exist before test execution can begin.
${wikiMarker(0)}

${simplePreflight()}

## QA Plan

${qaPlanText}

## Task

Analyze the QA plan above and produce a JSON file listing every dependency needed:

1. **Standalone files** — CSV, Excel, text, or other files that test scenarios import or upload.
   - Name them descriptively (e.g., \`test_prompt_3col.csv\`, \`monthly_data_2024.xlsx\`).
   - Use kebab-case or snake_case filenames with the correct extension.
   - Infer the content structure from the scenario steps.

2. **Strategy objects** — Platform objects that must exist in the test environment (dashboards, reports, dossiers, prompts, etc.).
   - Name them with a clear prefix and PascalCase (e.g., \`QA-AttrQual-Category-Dashboard\`).
   - Leave \`env_info: {}\` — environment details will be collected later.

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
      "env_info": {},
      "created": false
    }
  ]
}
\`\`\`

Write your output to ${outputFile}. The directory already exists; do not create it.`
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
