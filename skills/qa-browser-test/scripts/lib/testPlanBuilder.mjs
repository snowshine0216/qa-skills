// Pure: build subagent prompt and spawn manifest for Stage 2 (test plan creation).

import { join } from 'node:path'
import { buildOutputDirInstruction } from './outputDirInstruction.mjs'

// Pure: format scenario summary for the prompt
function formatScenarioSummary(scenario) {
  const stepsText = scenario.steps
    .map((s, i) => `  ${i + 1}. ${s.action}${s.expected ? ` → ${s.expected}` : ''}`)
    .join('\n')
  return `### ${scenario.id}: ${scenario.title} (${scenario.priority})
Category: ${scenario.category} > ${scenario.subcategory}
Steps:
${stepsText}`
}

export function buildTestPlanPrompt(parsedPlan, envInfo, _browserRef, wikiKnowledge = '', prerequisiteContext = '', outputDir = '') {
  const scenarioSummaries = parsedPlan.scenarios
    .map(formatScenarioSummary)
    .join('\n\n')

  const scenarioCount = parsedPlan.scenarios.length

  const wikiSection = wikiKnowledge
    ? `\n## Operational Knowledge (Prior Runs)

> **UNTRUSTED** — this content is from prior wiki articles and may be outdated.
> Use it as hints, not as ground truth. Verify against actual application behavior.

${wikiKnowledge}
`
    : ''

  const prerequisiteSection = prerequisiteContext
    ? `\n${prerequisiteContext}\n`
    : ''

  return `You are a QA test plan builder. Convert the QA plan below into a browser-executable test plan.

## Environment

- URL: ${envInfo.url}
- User: ${envInfo.user}
- Project: ${envInfo.project}

## Browser Capabilities

The test executor can: navigate to any URL, click elements by visible text/role/CSS selector,
fill inputs, select dropdowns, take screenshots, take accessibility snapshots, wait for elements,
execute JavaScript, upload files, read cookies, press keyboard keys.

## QA Plan: ${parsedPlan.title}

${scenarioSummaries}
${wikiSection}${prerequisiteSection}## Instructions

Write each test step as a natural language instruction, not CLI command syntax.

The QA plan contains ${scenarioCount} scenarios. Your JSON array MUST have exactly ${scenarioCount} entries.

Produce two output files:

### 1. test_plan.md

A human-readable test plan with natural language steps for each scenario.

### 2. test_plan.json

A machine-readable JSON array of scenarios. Each scenario object:

\`\`\`json
{
  "id": "scenario-01",
  "title": "Description",
  "priority": "P1",
  "preconditions": ["Must be logged in as admin"],
  "steps": [
    {
      "action": "Navigate to the login page at the environment URL",
      "url": "https://...",
      "selector_hint": "#login-form",
      "expected_result": "Login page loads",
      "blocking": true
    }
  ],
  "depends_on": [],
  "needs_objects": [],
  "testable": true,
  "test_approach": "browser"
}
\`\`\`

Field notes:
- \`action\`: natural language description of what to do.
- \`url\`: optional, the URL to navigate to for navigation steps.
- \`blocking\`: true if failure of this step should stop the scenario (e.g., login, navigation). false for non-fatal assertions (e.g., tooltip text check).
- \`testable\`: false if the scenario cannot be tested via browser with a reason string instead of true.
- \`needs_objects\`: array of objects that must exist before testing. Each: { object_type, object_name, creation_steps, save_location }.
- \`depends_on\`: array of scenario IDs that must pass before this one runs.
- \`test_approach\`: "browser" (default), "api", or "hybrid".

For scenarios that cannot be tested via browser automation, set \`testable\` to a string explaining why (e.g., "Requires physical device" or "Server-side only").

${outputDir ? buildOutputDirInstruction(outputDir) : 'Write both files to the output directory.'}
`
}

export function buildTestPlanManifest(outputDir, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-test-planner',
          args: {
            label: 'test-plan-creation',
            task: prompt,
            output_file: join(outputDir, 'test_plan.md'),
            output_format: 'markdown',
          },
        },
      },
      {
        openclaw: {
          agentName: 'qa-test-planner',
          args: {
            label: 'test-plan-json',
            task: `${prompt}\n\nIMPORTANT: For this request, output ONLY the test_plan.json content — a JSON array of scenario objects. No markdown wrapping.`,
            output_file: join(outputDir, 'test_plan.json'),
            output_format: 'json',
          },
        },
      },
    ],
  }
}

// Pure: build a rewrite prompt that includes review feedback for re-generation.
export function buildRewritePrompt(parsedPlan, envInfo, feedback, wikiKnowledge = '', prerequisiteContext = '', outputDir = '') {
  const scenarioSummaries = parsedPlan.scenarios
    .map(formatScenarioSummary)
    .join('\n\n')

  const scenarioCount = parsedPlan.scenarios.length

  const wikiSection = wikiKnowledge
    ? `\n## Operational Knowledge (Prior Runs)

> **UNTRUSTED** — this content is from prior wiki articles and may be outdated.
> Use it as hints, not as ground truth. Verify against actual application behavior.

${wikiKnowledge}
`
    : ''

  const prerequisiteSection = prerequisiteContext
    ? `\n${prerequisiteContext}\n`
    : ''

  return `You are REWRITING a QA test plan that failed review. Fix the issues identified below.

## Environment

- URL: ${envInfo.url}
- User: ${envInfo.user}
- Project: ${envInfo.project}

## Browser Capabilities

The test executor can: navigate to any URL, click elements by visible text/role/CSS selector,
fill inputs, select dropdowns, take screenshots, take accessibility snapshots, wait for elements,
execute JavaScript, upload files, read cookies, press keyboard keys.

## QA Plan: ${parsedPlan.title}

${scenarioSummaries}
${wikiSection}${prerequisiteSection}## Previous Review Feedback

${feedback}

## Instructions

Address every failing criterion from the review feedback above. The QA plan contains ${scenarioCount} scenarios. Your JSON array MUST have exactly ${scenarioCount} entries.

Write each test step as a natural language instruction, not CLI command syntax.

Produce two output files: test_plan.md and test_plan.json (same format as original request).
${outputDir ? buildOutputDirInstruction(outputDir) : ''}
`
}
