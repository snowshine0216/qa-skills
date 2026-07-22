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
const PRE_REQUISITES_SECTION_RE = /(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/
const FIXTURE_TABLE_ROW_RE = /^\|\s*([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\s*\|/
const FIXTURE_REF_RE = /\b([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\b/g

// Form A: declared fixture names from table rows in the Pre-Requisites section body.
function collectDeclaredFixtures(sectionBody) {
  const declared = new Set()
  for (const line of sectionBody.split('\n')) {
    const m = line.match(FIXTURE_TABLE_ROW_RE)
    if (m) declared.add(m[1])
  }
  return declared
}

// Referenced fixture-style identifiers from the rest of the plan (post-section body).
// A fresh RegExp copy per call — FIXTURE_REF_RE carries the `g` flag's stateful
// lastIndex, so reusing the module-level instance across calls would silently
// skip matches on every call after the first.
function collectReferencedFixtures(planBody) {
  const referenced = new Set()
  const re = new RegExp(FIXTURE_REF_RE)
  let m
  while ((m = re.exec(planBody)) !== null) {
    referenced.add(m[1])
  }
  return referenced
}

function crossReferenceWarnings(declared, referenced) {
  const warnings = []
  for (const ref of referenced) {
    if (!declared.has(ref)) {
      warnings.push(`Scenario references fixture \`${ref}\` but it is not declared in the Pre-Requisites section.`)
    }
  }
  for (const dec of declared) {
    if (!referenced.has(dec)) {
      warnings.push(`Pre-Requisites declares fixture \`${dec}\` but it is never referenced by any scenario (dead fixture).`)
    }
  }
  return warnings
}

export function validatePreRequisites(markdown) {
  if (typeof markdown !== 'string' || markdown.length === 0) {
    return { warnings: ['Plan markdown is empty — Pre-Requisites validator skipped'] }
  }

  const sectionMatch = markdown.match(PRE_REQUISITES_SECTION_RE)
  if (!sectionMatch) {
    return { warnings: ['Plan is missing the `## Pre-Requisites` section. Add Form A (fixture tables) or Form B ("No additional fixtures required").'] }
  }

  const sectionBody = sectionMatch[2]
  // Form B = single-line "No additional fixtures required" — skip cross-ref checks.
  if (/no additional fixtures required/i.test(sectionBody)) {
    return { warnings: [] }
  }

  const planBody = markdown.slice(sectionMatch.index + sectionMatch[0].length)
  const declared = collectDeclaredFixtures(sectionBody)
  const referenced = collectReferencedFixtures(planBody)
  return { warnings: crossReferenceWarnings(declared, referenced) }
}
