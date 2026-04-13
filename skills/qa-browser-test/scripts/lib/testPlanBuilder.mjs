// Pure: build subagent prompt and spawn manifest for Stage 2 (test plan creation).

import { join } from 'node:path'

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

export function buildTestPlanPrompt(parsedPlan, envInfo, browserRef) {
  const scenarioSummaries = parsedPlan.scenarios
    .map(formatScenarioSummary)
    .join('\n\n')

  return `You are a QA test plan builder. Convert the QA plan below into a browser-executable test plan.

## Environment

- URL: ${envInfo.url}
- User: ${envInfo.user}
- Project: ${envInfo.project}

## Available Browser Commands

${browserRef}

## QA Plan: ${parsedPlan.title}

${scenarioSummaries}

## Instructions

Produce two output files:

### 1. test_plan.md

A human-readable test plan with browser-specific steps for each scenario.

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
      "action": "goto https://...",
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
- \`blocking\`: true if failure of this step should stop the scenario (e.g., login, navigation). false for non-fatal assertions (e.g., tooltip text check).
- \`testable\`: false if the scenario cannot be tested via browser with a reason string instead of true.
- \`needs_objects\`: array of objects that must exist before testing. Each: { object_type, object_name, creation_steps, save_location }.
- \`depends_on\`: array of scenario IDs that must pass before this one runs.
- \`test_approach\`: "browser" (default), "api", or "hybrid".

For scenarios that cannot be tested via browser automation, set \`testable\` to a string explaining why (e.g., "Requires physical device" or "Server-side only").

Write both files to the output directory.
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
