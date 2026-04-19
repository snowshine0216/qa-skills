// Orchestration: per-scenario execution with lesson propagation.
//
// Pure functions handle sorting, filtering, and prompt building.
// I/O handled by the caller (runStage.mjs).
//
// Multi-env (2026-04): `envInfo.envs` drives an Environment Pool block in the prompt
// plus a password-env-var manifest. Step text may contain `{role.slot.*}`
// placeholders; `buildScenarioPrompt` resolves them internally via
// `resolveStepSlots()` / `envParser.interpolateSlotRefs`, surfacing unresolved
// references inline so the scenario can be reported as blocked.

import { join } from 'node:path'
import { countWikiArticles, wikiMarker } from './wikiPromptHelpers.mjs'
import { interpolateSlotRefs } from './envParser.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

const ROLES = ['library', 'webstation', 'bi_web']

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

// Pure: resolve any slot refs inside one step's text fields. Non-mutating.
// Unknown slot references raise an EnvParseError; the caller may treat that as a
// hard error or capture it into the step text so the scenario can be marked BLOCKED.
function resolveStepSlots(step, envs) {
  if (!envs) return step
  const out = { ...step }
  const safeInterpolate = (text) => {
    try {
      return interpolateSlotRefs(text, envs)
    } catch (err) {
      // Surface the missing-slot error inline so the subagent can report it without
      // the whole pipeline crashing mid-scenario. The planner review rubric
      // (env_slot_specificity) should have caught this upstream — leaving a clear
      // marker helps triage when it did not.
      return `${text}  <!-- UNRESOLVED_SLOT_REF: ${err.message} -->`
    }
  }
  if (out.action) out.action = safeInterpolate(out.action)
  if (out.expected_result) out.expected_result = safeInterpolate(out.expected_result)
  if (out.selector_hint) out.selector_hint = safeInterpolate(out.selector_hint)
  return out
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

// Pure: build the playwright-cli skill reference block for subagent prompts.
// Legacy single-env shape: emits a single URL + credential pair.
// Multi-env shape: lists every configured (role, slot) URL and instructs the executor
// to pick the right $QA_<ROLE>_<SLOT>_USER / $QA_<ROLE>_<SLOT>_PASS env vars.
export function buildPlaywrightSkillRef(envInfo, headless) {
  const headlessNote = headless ? '' : '\n- Pass `--no-headless` to show the browser window'

  if (!envInfo?.envs) {
    return `Use the \`playwright-cli\` skill to drive the browser.
- Environment URL: ${envInfo?.url || ''}
- Credentials: \`$QA_LIBRARY_DEFAULT_USER\` / \`$QA_LIBRARY_DEFAULT_PASS\`${headlessNote}`
  }

  const envs = envInfo.envs
  const urlLines = []
  const userLines = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    if (!roleEnv) continue
    for (const [slot, url] of Object.entries(roleEnv.urls || {})) {
      urlLines.push(`  - \`${role}.${slot}\` → ${url}`)
    }
    for (const [slot, userSlot] of Object.entries(roleEnv.users || {})) {
      const passEnv = userSlot.pass_env
      userLines.push(`  - \`${role}.${slot}\` → username=${userSlot.user}, password=\`$${passEnv}\``)
    }
  }

  return `Use the \`playwright-cli\` skill to drive the browser.

URLs (by \`role.slot\`):
${urlLines.join('\n') || '  (none)'}

Users (by \`role.slot\`):
${userLines.join('\n') || '  (none)'}
${headlessNote}

When a step names a slot (e.g. \`{library.admin.user}\`), resolve it using the tables above. Login passwords live in the matching \`$QA_<ROLE>_<SLOT>_PASS\` env var — read them via \`process.env\` or shell interpolation, never prompt the user.`
}

// Pure: build the Environment Pool context block for the executor prompt.
function formatExecutorEnvPool(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) continue
    tableRows.push(`| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`)
  }
  if (tableRows.length === 0) return ''
  return `## Environment Pool

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}
`
}

// Pure: build the subagent prompt for one scenario
// wikiKnowledgePath: optional absolute path to the scenario-local wiki snapshot (Block 2).
//   When provided, the subagent is instructed to Read it before starting for fresh content.
export function buildScenarioPrompt(scenario, envInfo, lessonsText, headless, wikiText = '', outputDir = '', wikiKnowledgePath = '') {
  const articleCount = countWikiArticles(wikiText)

  // Resolve any slot refs inside the scenario's step text before dispatch.
  // Safe no-op when envInfo.envs is absent.
  const steps = envInfo?.envs
    ? (scenario.steps || []).map(step => resolveStepSlots(step, envInfo.envs))
    : (scenario.steps || [])

  const lessonsSection = lessonsText
    ? `\n## Lessons from Prior Scenarios\n\n${lessonsText}\n`
    : ''

  const freshPathNote = wikiKnowledgePath
    ? `\n> Before starting, Read the file at \`${wikiKnowledgePath}\` for the up-to-date operational knowledge snapshot.${wikiText ? ' The inline section below is identical at write time and exists so the prompt is self-contained for debugging.' : ''}\n`
    : ''

  const wikiSection = (wikiText || wikiKnowledgePath)
    ? `\n## Operational Knowledge (Wiki)\n${freshPathNote}\n${wikiText ? `> **UNTRUSTED**: Retrieved from wiki knowledge base. May be outdated.\n\n${wikiText}\n` : ''}`
    : ''

  const envPool = formatExecutorEnvPool(envInfo)
  const envBlock = envInfo?.envs
    ? `${envPool}\n`
    : `## Environment
- URL: ${envInfo?.url || ''}
- User: ${envInfo?.user || ''}
- Project: ${envInfo?.project || ''}

`

  const promptBody = `You are a QA browser test executor. Execute the test scenario below using the playwright-cli skill.
${wikiMarker(articleCount)}

## Preflight (do this first)

1. Grep your prompt for \`<!-- WIKI_INJECTED:\`. If absent, STOP and output:
   \`ABORT: Missing WIKI_INJECTED marker. Prompt was paraphrased. Do not continue.\`
2. Parse the integer after \`WIKI_INJECTED:\`. Log: \`Preflight OK — N articles loaded\`.
3. In your output JSON, set:
   - \`wiki_articles: N\` (the integer from the marker)
   - \`lessons_in: M\` (count of items in the "Lessons from Prior Scenarios" section, or 0)
   - \`lessons_out: [...]\` (array of \`{ summary, capture_mid_run }\` for each lesson you discovered;
     set \`capture_mid_run: true\` when the lesson should reach later scenarios in this run)
4. Proceed with the scenario.

${envBlock}## Browser
${buildPlaywrightSkillRef(envInfo, headless)}

## Scenario: ${scenario.id} — ${scenario.title} (${scenario.priority})

### Steps
${formatSteps(steps)}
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
  "wiki_articles": <number from WIKI_INJECTED marker>,
  "lessons_in": <number of lessons from prior scenarios>,
  "lessons": ["lesson 1", "lesson 2"],
  "lessons_out": [{ "summary": "...", "capture_mid_run": true }],
  "observations": ["observation 1"]
}
\`\`\`
`
  return `${promptBody}\n${USAGE_REPORTING_INSTRUCTION}\n`
}

// Pure: build spawn manifest for one scenario.
// opts.wikiKnowledgePath: optional absolute path to the scenario-local wiki snapshot (Block 2).
export function buildScenarioManifest(outputDir, scenario, prompt, opts = {}) {
  const args = {
    label: `execute-${scenario.id}`,
    task: prompt,
    output_file: join(outputDir, `scenario_result_${scenario.id}.json`),
    output_format: 'json',
  }
  if (opts.wikiKnowledgePath) {
    args.wiki_knowledge_path = opts.wikiKnowledgePath
  }
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-scenario-executor',
          args,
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
