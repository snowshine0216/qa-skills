/**
 * Warn-only validator that checks the Pre-Requisites section.
 *
 * Pure function. No I/O. Returns { warnings: string[] }.
 *
 *  - WARN if `## Pre-Requisites` heading is missing entirely.
 *  - WARN per fixture-style identifier referenced in scenarios but not declared in the section.
 *  - WARN per fixture declared in the section that is never referenced by any scenario.
 *
 * Fixture-style identifier is matched as `[A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+`
 * (e.g. DSH_BasicGrid, PV_RemoveViz, USR_Owner).
 */
export function validatePreRequisites(markdown) {
  const warnings = []
  if (typeof markdown !== 'string' || markdown.length === 0) {
    return { warnings: ['Plan markdown is empty — Pre-Requisites validator skipped'] }
  }

  const sectionMatch = markdown.match(/(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/)
  if (!sectionMatch) {
    warnings.push('Plan is missing the `## Pre-Requisites` section. Add Form A (fixture tables) or Form B ("No additional fixtures required").')
    return { warnings }
  }

  const sectionBody = sectionMatch[2]
  const planBody = markdown.slice(sectionMatch.index + sectionMatch[0].length)

  // Form B = single-line "No additional fixtures required" — skip cross-ref checks.
  if (/no additional fixtures required/i.test(sectionBody)) {
    return { warnings }
  }

  // Form A: collect declared fixture names from table rows.
  const declared = new Set()
  for (const line of sectionBody.split('\n')) {
    const m = line.match(/^\|\s*([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\s*\|/)
    if (m) declared.add(m[1])
  }

  // Collect referenced fixture-style identifiers from the rest of the plan.
  const referenced = new Set()
  const fixtureRefRe = /\b([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\b/g
  let m
  while ((m = fixtureRefRe.exec(planBody)) !== null) {
    referenced.add(m[1])
  }

  // Scenarios reference a fixture not in the section.
  for (const ref of referenced) {
    if (!declared.has(ref)) {
      warnings.push(`Scenario references fixture \`${ref}\` but it is not declared in the Pre-Requisites section.`)
    }
  }

  // Section declares a fixture but no scenario references it.
  for (const dec of declared) {
    if (!referenced.has(dec)) {
      warnings.push(`Pre-Requisites declares fixture \`${dec}\` but it is never referenced by any scenario (dead fixture).`)
    }
  }

  return { warnings }
}
