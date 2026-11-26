// The break paths of a TLC run's out/report.md (qa-test-plan statechart): each "## <RULE> breaks" section, its
// "The shortest path has N steps:" count and its numbered lines, "0. <start state>" then "k. <step>: <state>".
// Pure. A step label has no ": " of its own, so only the first one splits step from state (a state label may
// hold one: "Asked: save your report?"). No report → null; a report with no break → [].
const BREAKS = /^## (\S+) breaks$/
const STEPS = /(?:shortest path has|It has) (\d+) steps?:/
const NUMBERED = /^(\d+)\.\s+(.*)$/

const stepOf = (text) => {
  const at = text.indexOf(': ')
  return at < 0 ? { step: text, state: null } : { step: text.slice(0, at), state: text.slice(at + 2) }
}

// The section's lines: from the heading to the next heading.
const sectionAt = (lines, i) => {
  const rest = lines.slice(i + 1)
  const end = rest.findIndex((line) => line.startsWith('#'))
  return end < 0 ? rest : rest.slice(0, end)
}

const pathOf = (section) => {
  const numbered = section.map((line) => NUMBERED.exec(line.trim())).filter(Boolean).map((m) => ({ k: Number(m[1]), text: m[2] }))
  const start = numbered.find((l) => l.k === 0)?.text ?? null
  return { start, path: numbered.filter((l) => l.k > 0).map((l) => stepOf(l.text)) }
}

const breakAt = (lines, i) => {
  const name = BREAKS.exec(lines[i].trim())?.[1]
  if (!name) return []
  const section = sectionAt(lines, i)
  const steps = section.map((line) => STEPS.exec(line)).find(Boolean)
  return [{ name, steps: steps ? Number(steps[1]) : null, ...pathOf(section) }]
}

export const parseBreakPaths = (text) => {
  if (typeof text !== 'string') return null
  const lines = text.split('\n')
  return lines.flatMap((_, i) => breakAt(lines, i))
}
