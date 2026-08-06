const CANONICAL_LAYERS = Object.freeze([
  'EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery', 'Regression / Known Risks',
  'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions',
])
const SOURCE_FAMILIES = Object.freeze(['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'])
const JOURNEY_HEADER = '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |'

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const count = (text, pattern) => [...String(text).matchAll(pattern)].length
const sourceFamily = (value) => String(value ?? '').trim().toLowerCase() === 'github/pr' ? 'github' : String(value ?? '').trim().toLowerCase()

export function extractScenarioRows(text) {
  return [...String(text).matchAll(/^\s*[*-]\s*<(?<priority>P[0-3])>\s*(?:\[(?<id>[A-Z]+-\d+)\]\s*)?(?<title>.+?)\s*$/gm)]
    .map(({ groups }) => ({ scenario_id: groups.id ?? null, priority: groups.priority, title: groups.title.trim() }))
}

function canonicalResult(text) {
  const violations = []
  let populated = 0
  for (const layer of CANONICAL_LAYERS) {
    const heading = new RegExp(`^\\s*- ${escape(layer)}\\s*$`, 'gm')
    const occurrences = [...text.matchAll(heading)]
    if (occurrences.length !== 1) { violations.push(`canonical layer must occur exactly once: ${layer}`); continue }
    const section = text.slice(occurrences[0].index + occurrences[0][0].length).split(/^\s*- (?:EndToEnd|Core Functional Flows|Error Handling \/ Recovery|Regression \/ Known Risks|Compatibility|Security|i18n|Accessibility|Performance \/ Resilience|Out of Scope \/ Assumptions)\s*$/m)[0]
    if (!/^\s*[*-]\s*<P[0-3]>/m.test(section)) violations.push(`canonical layer has no priority scenario: ${layer}`)
    else populated += 1
  }
  return { violations, populated }
}

function sourceResult(text, existingPaths, validBindings) {
  const section = text.split(/^## Source Traceability Audit\s*$/m)[1]?.split(/^## /m)[0] ?? ''
  const rows = section.split('\n').filter((line) => /^\|.*\|\s*$/.test(line)).map((line) => line.slice(1, -1).split('|').map((cell) => cell.trim()))
  const data = rows.filter((cells) => SOURCE_FAMILIES.includes(sourceFamily(cells[0])))
  const violations = []
  let valid = 0
  for (const family of SOURCE_FAMILIES) {
    const matches = data.filter((cells) => sourceFamily(cells[0]) === family)
    if (matches.length !== 1) { violations.push(`source family must occur exactly once: ${family}`); continue }
    const [, disposition, artifact, binding, reason] = matches[0]
    const pathExists = existingPaths.has(artifact)
    const bindingResolves = String(binding ?? '').split(/[\s,;]+/).filter(Boolean).some((token) => validBindings.has(token))
    const applied = disposition === 'applied' && pathExists && bindingResolves
    const notApplicable = disposition === 'not_applicable' && pathExists && Boolean(reason)
    if (!applied && !notApplicable) violations.push(`invalid source traceability disposition: ${family}`)
    else valid += 1
  }
  return { violations, valid }
}

function journeyResult(text, scenarios) {
  const violations = []
  const scenarioIdsByTitle = new Map(scenarios.map((row) => [row.title, row.scenario_id]))
  const scenarioIds = []
  if (count(text, new RegExp(`^${escape(JOURNEY_HEADER)}$`, 'gm')) !== 1) violations.push('Journey Synthesis header must occur exactly once')
  if (/(^|[^-])->/.test(text)) violations.push('ASCII journey arrow is forbidden')
  const section = text.split(/^## Journey Synthesis Table\s*$/m)[1]?.split(/^## /m)[0] ?? ''
  const titles = new Set(scenarios.map((row) => row.title))
  const rows = section.split('\n').filter((line) => /^\|.*\|\s*$/.test(line)).map((line) => line.slice(1, -1).split('|').map((cell) => cell.trim()))
    .filter((cells) => cells.length === 6 && cells[0] !== 'journey_name' && !/^---/.test(cells[0]))
  if (rows.length === 0) violations.push('Journey Synthesis Table has no data rows')
  for (const cells of rows) {
    for (const chain of cells.slice(1, 4)) {
      if (['—', 'N/A'].includes(chain)) continue
      for (const node of chain.split('→').map((part) => part.trim()).filter(Boolean)) {
        if (!titles.has(node)) violations.push(`unknown journey node: ${node}`)
        else if (scenarioIdsByTitle.get(node)) scenarioIds.push(scenarioIdsByTitle.get(node))
      }
    }
  }
  return { violations, scenarioIds: [...new Set(scenarioIds)] }
}

export function validateFinalPlan(text, { templateSha256, existingPaths = new Set(), ledgerBindingIds = new Set() } = {}) {
  const content = String(text ?? '')
  const scenarios = extractScenarioRows(content)
  const canonical = canonicalResult(content)
  const validBindings = new Set([...ledgerBindingIds, ...scenarios.map((row) => row.scenario_id).filter(Boolean)])
  const sources = sourceResult(content, existingPaths, validBindings)
  const journey = journeyResult(content, scenarios)
  const violations = [...canonical.violations, ...sources.violations, ...journey.violations]
  if (count(content, /^Feature QA Plan \(BCIN-8194\)\s*$/gm) !== 1) violations.push('exact BCIN-8194 title must occur once')
  if (count(content, /^## Pre-Requisites\s*$/gm) !== 1) violations.push('Pre-Requisites heading must occur once')
  if (scenarios.length === 0) violations.push('final plan has no priority scenarios')
  if (scenarios.some((row) => !row.scenario_id)) violations.push('every final scenario requires a stable scenario ID')
  if (templateSha256 && !content.includes(`template_sha256: ${templateSha256}`)) violations.push('final plan is missing template digest binding')
  if (/<(?:FEATURE_ID|Object-Type-[AB]|fixture name|minimal shape|purpose tag|user fixture|profile description)>/i.test(content)) violations.push('unresolved template placeholder')
  return {
    violations: [...new Set(violations)], final_contract_ok: violations.length === 0,
    populated_canonical_layers: canonical.populated, valid_source_families: sources.valid,
    journey_ok: journey.violations.length === 0, journey_scenario_ids: journey.scenarioIds, scenario_count: scenarios.length,
    p0_count: scenarios.filter((row) => row.priority === 'P0').length,
    final_scenario_ids: scenarios.map((row) => row.scenario_id).filter(Boolean),
  }
}
