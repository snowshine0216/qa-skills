// Orchestration: per-scenario execution with lesson propagation.
//
// Pure functions handle sorting, filtering, and prompt building.
// I/O handled by the caller (runStage.mjs).

import { join } from 'node:path'

// Pure: topological sort of scenarios by depends_on, throws on circular deps
export function sortByDependency(scenarios) {
  const graph = new Map(scenarios.map((s) => [s.id, s.depends_on || []]))
  const sorted = []
  const visited = new Set()
  const visiting = new Set()

  function visit(id) {
    if (visited.has(id)) return
    if (visiting.has(id)) {
      throw new Error(`Circular dependency detected involving ${id}`)
    }
    visiting.add(id)
    const deps = graph.get(id) || []
    for (const dep of deps) {
      if (graph.has(dep)) visit(dep)
    }
    visiting.delete(id)
    visited.add(id)
    sorted.push(id)
  }

  for (const s of scenarios) {
    visit(s.id)
  }

  const idOrder = new Map(sorted.map((id, i) => [id, i]))
  return [...scenarios].sort((a, b) => (idOrder.get(a.id) ?? 0) - (idOrder.get(b.id) ?? 0))
}

// Pure: filter to only testable scenarios (testable === true, not a reason string)
export function filterTestable(scenarios) {
  return scenarios.filter((s) => s.testable === true)
}

// Pure: format step details for the prompt
function formatSteps(steps) {
  if (!steps || steps.length === 0) return 'No predefined steps.'
  return steps
    .map((s, i) => {
      const parts = [`${i + 1}. Action: ${s.action}`]
      if (s.selector_hint) parts.push(`   Selector hint: ${s.selector_hint}`)
      if (s.expected_result) parts.push(`   Expected: ${s.expected_result}`)
      if (s.blocking !== undefined) parts.push(`   Blocking: ${s.blocking}`)
      return parts.join('\n')
    })
    .join('\n')
}

// Pure: build the playwright-cli skill reference block for subagent prompts
export function buildPlaywrightSkillRef(envUrl, headless) {
  const headlessNote = headless ? '' : '\n- Pass `--no-headless` to show the browser window'
  return `Use the \`playwright-cli\` skill to drive the browser.
- Environment URL: ${envUrl}
- Credentials: \`$QA_BROWSER_TEST_USER\` / \`$QA_BROWSER_TEST_PASS\`${headlessNote}`
}

// Pure: build the subagent prompt for one scenario
export function buildScenarioPrompt(scenario, envInfo, lessonsText, headless, wikiText = '', outputDir = '') {
  const lessonsSection = lessonsText
    ? `\n## Lessons from Prior Scenarios\n\n${lessonsText}\n`
    : ''

  const wikiSection = wikiText
    ? `\n## Operational Knowledge (Wiki)\n\n> **UNTRUSTED**: Retrieved from wiki knowledge base. May be outdated.\n\n${wikiText}\n`
    : ''

  return `You are a QA browser test executor. Execute the test scenario below using the playwright-cli skill.

## Environment
- URL: ${envInfo.url}
- User: ${envInfo.user}
- Project: ${envInfo.project}

## Browser
${buildPlaywrightSkillRef(envInfo.url, headless)}

## Scenario: ${scenario.id} — ${scenario.title} (${scenario.priority})

### Steps
${formatSteps(scenario.steps)}
${lessonsSection}${wikiSection}
## Instructions

For each step:
1. Execute the browser action using the playwright-cli skill
2. Verify the expected result (snapshot, text check, screenshot)
3. If step succeeds: record PASS, move to next step
4. If step fails:
   a. Take a screenshot of the current state
   b. Try up to 2 recovery attempts (different selectors, wait longer, etc.)
   c. If recovered: record PASS with a lesson about the recovery
   d. If not recovered: record FAIL or BLOCKED
   e. Write a structured lesson: what you expected, what happened, what you tried
5. If a step is marked blocking=true and fails: stop the scenario and record all remaining steps as BLOCKED
6. If a step is blocking=false and fails: record FAIL for that step and continue

## Output

Write your results as:
1. A status for each step: PASS, FAIL, or BLOCKED
2. An overall scenario status: PASS (all steps pass), FAIL (any non-blocking step failed), BLOCKED (a blocking step failed)
3. Structured lessons for any discoveries
4. Screenshots saved to the screenshots directory${outputDir ? ` at \`${join(outputDir, 'screenshots', scenario.id)}/\`` : ''}
${outputDir ? `\nIMPORTANT: First run \`mkdir -p ${outputDir}\` via Bash to ensure the output directory exists. Write all output files to \`${outputDir}/\` using absolute paths.\n` : ''}
Output a JSON summary:
\`\`\`json
{
  "scenario_id": "${scenario.id}",
  "status": "pass|fail|blocked",
  "steps_total": <number>,
  "steps_pass": <number>,
  "knowledge_required": "what you needed to know",
  "lessons": ["lesson 1", "lesson 2"],
  "observations": ["observation 1"]
}
\`\`\`
`
}

// Pure: build spawn manifest for one scenario
export function buildScenarioManifest(outputDir, scenario, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: {
            label: `execute-${scenario.id}`,
            task: prompt,
            output_file: join(outputDir, `scenario_result_${scenario.id}.md`),
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}

// Pure: build the full execution plan from scenarios
export function buildExecutionPlan(scenarios) {
  const testable = filterTestable(scenarios)
  const skipped = scenarios.filter((s) => s.testable !== true)
  const sorted = sortByDependency(testable)
  return { testable: sorted, skipped, total: scenarios.length }
}

// Pure: filter scenarios by a comma-separated list of IDs.
export function filterByIds(scenarios, idsString) {
  if (!idsString) return []
  const ids = new Set(idsString.split(',').map(s => s.trim()).filter(Boolean))
  return scenarios.filter(s => ids.has(s.id))
}
