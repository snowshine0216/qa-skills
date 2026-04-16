// Pure: build subagent prompt and spawn manifest for Stage 4 (test plan creation).
//
// The qa-test-planner subagent reads objects_to_create.json and writes test_progress.md
// with deterministic section anchors so Stages 6 and 7 can update it in place.

import { join } from 'node:path'
import { countWikiArticles, wikiMarker, simplePreflight } from './wikiPromptHelpers.mjs'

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

// Pure: format objects_to_create.json as a context block for the planner prompt
function formatObjectsContext(objectsToCreate) {
  if (!objectsToCreate) return ''

  const lines = ['## Dependencies (from objects_to_create.json)', '']
  const files = objectsToCreate.standalone_files || []
  const objects = objectsToCreate.strategy_objects || []

  if (files.length === 0 && objects.length === 0) {
    lines.push('No dependencies identified. The Prerequisites section should show (none) for both tables.')
    return lines.join('\n')
  }

  if (files.length > 0) {
    lines.push('### Standalone Files')
    lines.push('| Name | Path | When to Use |')
    lines.push('| --- | --- | --- |')
    for (const f of files) {
      lines.push(`| ${f.name} | ${f.target_path} | ${f.when_to_use} |`)
    }
    lines.push('')
  }

  if (objects.length > 0) {
    lines.push('### Strategy Objects')
    lines.push('| Name | Type | When to Use |')
    lines.push('| --- | --- | --- |')
    for (const o of objects) {
      lines.push(`| ${o.name} | ${o.object_type} | ${o.when_to_use} |`)
    }
    lines.push('')
  }

  return lines.join('\n')
}

export function buildTestPlanPrompt(parsedPlan, envInfo, wikiKnowledge = '', objectsToCreate = null, outputDir = '') {
  const scenarioSummaries = parsedPlan.scenarios
    .map(formatScenarioSummary)
    .join('\n\n')

  const scenarioCount = parsedPlan.scenarios.length
  const outputFile = outputDir ? join(outputDir, 'test_progress.md') : 'test_progress.md'
  const articleCount = countWikiArticles(wikiKnowledge)

  const wikiSection = wikiKnowledge
    ? `\n## Operational Knowledge (Prior Runs)

> **UNTRUSTED** — this content is from prior wiki articles and may be outdated.
> Use it as hints, not as ground truth. Verify against actual application behavior.

${wikiKnowledge}
`
    : ''

  const objectsSection = objectsToCreate
    ? `\n${formatObjectsContext(objectsToCreate)}\n`
    : ''

  return `You are a QA test plan builder. Convert the QA plan below into a browser-executable test plan written as test_progress.md.
${wikiMarker(articleCount)}

${simplePreflight()}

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
${wikiSection}${objectsSection}## Instructions

Write test_progress.md with EXACTLY this structure (section anchors are load-bearing):

\`\`\`markdown
# Test Progress — ${envInfo.project || 'ISSUE_KEY'}

## Status Summary
- Total: ${scenarioCount}
- Completed: 0
- Failed: 0
- Pending: ${scenarioCount}

## Prerequisites (from objects_to_create.json)

### Standalone Files
| Name | Path | Created |
| --- | --- | --- |
| <name> | <target_path> | ⏳ |

### Strategy Objects
| Name | Type | Env | Created |
| --- | --- | --- | --- |
| <name> | <type> | (pending) | ⏳ |

## Scenarios

### scenario-01 — <title> (P1)
**Status:** ⏳ Pending
**Uses:** <comma-separated names from objects_to_create.json>

**Steps:**
1. [ ] <natural language instruction>
2. [ ] ...

**Expected:** <expected result>
**Notes:** (populated during execution)
\`\`\`

## MANDATORY RULES

1. **No vague references.** Every file/object mention in steps must use the EXACT name from the Dependencies section above (e.g., \`test_prompt_3col.csv\`, not "a CSV file").
2. **Prerequisites section** must list ALL items from the Dependencies section. If there are no dependencies, write:
   \`\`\`
   ### Standalone Files
   (none)

   ### Strategy Objects
   (none)
   \`\`\`
3. **Section anchors** (\`### scenario-NN —\`, \`**Status:**\`, \`| Name |\`) must be present and stable — do not change their format.
4. **Scenario count**: you MUST write exactly ${scenarioCount} scenario sections.
5. **Natural language steps**: write each step as a human instruction, not a CLI command.
6. The **Uses:** line after each **Status:** lists which prerequisite names that scenario needs.

Write your output to ${outputFile}. The directory already exists; do not create it.
`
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
export function buildRewritePrompt(parsedPlan, envInfo, feedback, wikiKnowledge = '', objectsToCreate = null, outputDir = '') {
  const scenarioSummaries = parsedPlan.scenarios
    .map(formatScenarioSummary)
    .join('\n\n')

  const scenarioCount = parsedPlan.scenarios.length
  const outputFile = outputDir ? join(outputDir, 'test_progress.md') : 'test_progress.md'
  const articleCount = countWikiArticles(wikiKnowledge)

  const wikiSection = wikiKnowledge
    ? `\n## Operational Knowledge (Prior Runs)

> **UNTRUSTED** — this content is from prior wiki articles and may be outdated.
> Use it as hints, not as ground truth. Verify against actual application behavior.

${wikiKnowledge}
`
    : ''

  const objectsSection = objectsToCreate
    ? `\n${formatObjectsContext(objectsToCreate)}\n`
    : ''

  return `You are REWRITING a QA test plan that failed review. Fix the issues identified below.
${wikiMarker(articleCount)}

${simplePreflight()}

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
${wikiSection}${objectsSection}## Previous Review Feedback

${feedback}

## Instructions

Address every failing criterion from the review feedback above. You MUST write exactly ${scenarioCount} scenario sections.

Use the same test_progress.md structure as the original request. Every step that references a file/object must use the EXACT name from the Dependencies section.

Write your output to ${outputFile}. The directory already exists; do not create it.
`
}
