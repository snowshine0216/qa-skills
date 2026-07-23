// Pure parser for frozen qa_plan_final.md snapshots (the house scenario grammar:
// `* <P1> Title` bullets under top-level `- Section` lists, with `- Applies to:` /
// `- Iterates:` metadata, step lines, and a strictly-deeper-indented oracle line;
// `### CS-*` Common Setup blocks referenced by name from scenario steps).
// A scenario's searchText inlines every Common Setup block it names (recursively) —
// that inlining IS the "explicit dependency chain" structural scoring recognizes.
const SCENARIO_LINE = /^(\s*)\* <(P\d)> (.+)$/
const SECTION_LINE = /^- (.+)$/
const HEADING_LINE = /^#{1,6} /
const CS_HEADING = /^### (CS-[\w-]+)\s*$/
const CS_REF = /\bCS-[\w-]+\b/g
const NON_EXECUTABLE_SECTION = /out of scope|assumptions|deferred|not applicable/i

function parseCommonSetups(lines) {
  return lines.reduce((acc, line, index) => {
    const match = line.match(CS_HEADING)
    if (!match) return acc
    const body = []
    for (const next of lines.slice(index + 1)) {
      // A CS body is the indented block under its heading: stop at the next
      // heading OR the first non-empty column-0 line (e.g. a top-level `- Section`).
      if (next.match(HEADING_LINE) || next.match(CS_HEADING)) break
      if (next.trim() !== '' && indentOf(next) === 0) break
      body.push(next)
    }
    return { ...acc, [match[1]]: body.join('\n') }
  }, {})
}

function indentOf(line) {
  return line.length - line.trimStart().length
}

function scenarioBlocks(lines) {
  const blocks = []
  let section = ''
  let current = null
  for (const line of lines) {
    const sectionMatch = line.match(SECTION_LINE)
    if (sectionMatch) {
      section = sectionMatch[1].trim()
      current = null
      continue
    }
    const scenarioMatch = line.match(SCENARIO_LINE)
    if (scenarioMatch) {
      current = { indent: indentOf(line), priority: scenarioMatch[2], title: scenarioMatch[3].trim(), section, lines: [] }
      blocks.push(current)
      continue
    }
    if (line.match(HEADING_LINE)) {
      current = null
      continue
    }
    if (current && line.trim() !== '') {
      if (indentOf(line) <= current.indent) {
        current = null
        continue
      }
      current.lines.push(line)
    }
  }
  return blocks
}

function expandSetupRefs(text, commonSetups, seen = new Set()) {
  const refs = [...new Set(text.match(CS_REF) ?? [])].filter((ref) => commonSetups[ref] && !seen.has(ref))
  return refs.reduce((acc, ref) => {
    const nextSeen = new Set([...seen, ref])
    return `${acc}\n${expandSetupRefs(commonSetups[ref], commonSetups, nextSeen)}`
  }, text)
}

function extractOracle(block) {
  const meaningful = block.lines.filter((line) => !/^\s*- (Applies to|Iterates):/.test(line))
  if (meaningful.length === 0) return ''
  const maxIndent = Math.max(...meaningful.map(indentOf))
  const stepIndents = meaningful.map(indentOf).filter((depth) => depth < maxIndent)
  if (stepIndents.length === 0) return '' // no strictly-deeper line -> no oracle recorded
  return meaningful.filter((line) => indentOf(line) === maxIndent).map((line) => line.trim().replace(/^- /, '')).join(' ')
}

// Additive (Task 4B): structured `- Iterates: <dimension> = <value>; …` lines.
// Split on the FIRST "=" only — values may carry arbitrary punctuation.
function extractIterates(block) {
  return block.lines
    .filter((line) => /^\s*- Iterates:/.test(line))
    .flatMap((line) => {
      const body = line.replace(/^\s*- Iterates:\s*/, '')
      const eq = body.indexOf('=')
      if (eq < 0) return []
      return [{
        dimension: body.slice(0, eq).trim(),
        values: body.slice(eq + 1).split(';').map((v) => v.trim()).filter(Boolean),
      }]
    })
}

function toScenario(block, commonSetups) {
  const appliesLine = block.lines.find((line) => /^\s*- Applies to:/.test(line))
  const appliesTo = appliesLine
    ? appliesLine.replace(/^\s*- Applies to:\s*/, '').split(';').map((s) => s.trim()).filter(Boolean)
    : []
  const ownText = [block.title, ...block.lines.map((line) => line.trim())].join('\n')
  return {
    title: block.title,
    priority: block.priority,
    section: block.section,
    appliesTo,
    iterates: extractIterates(block),
    searchText: expandSetupRefs(ownText, commonSetups),
    oracle: extractOracle(block),
    executable: !NON_EXECUTABLE_SECTION.test(block.section),
  }
}

// Pure: markdown -> { scenarios, commonSetups, executableScenarios, emptyChecks }.
export function parsePlan(markdown) {
  const lines = (markdown ?? '').split('\n')
  const commonSetups = parseCommonSetups(lines)
  const scenarios = scenarioBlocks(lines).map((block) => toScenario(block, commonSetups))
  const executable = scenarios.filter((s) => s.executable)
  return {
    scenarios,
    commonSetups,
    executableScenarios: executable.length,
    emptyChecks: executable.filter((s) => s.oracle === '').length,
  }
}
