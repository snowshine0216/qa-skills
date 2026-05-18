// Pure: strip dead-fixture rows from a plan's ## Pre-Requisites tables.
//
// Dead fixture = declared as a table row in Pre-Requisites but never referenced
// elsewhere in the plan (i.e. no scenario uses it). BCIN-7624 regression — the
// phase4b → phase6 review loop did not auto-fix these advisories; this post-
// processor removes them mechanically before the draft is promoted.

const FIXTURE_TABLE_ROW = /^\|\s*([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\s*\|/
const FIXTURE_ID_TOKEN = /\b([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\b/g
// Section ends at the next `## ` heading OR the first top-level layer bullet
// (`- EndToEnd`, `- Functional`, etc.), matching validatePreRequisites' parser.
const PRE_REQ_SECTION = /(^|\n)(##\s+Pre-Requisites\s*\n[\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/

function collectReferences(planBody) {
  const refs = new Set()
  let m
  while ((m = FIXTURE_ID_TOKEN.exec(planBody)) !== null) refs.add(m[1])
  return refs
}

function partitionSection(markdown) {
  const match = markdown.match(PRE_REQ_SECTION)
  if (!match) return null
  const sectionStart = (match.index ?? 0) + match[1].length
  const sectionEnd = sectionStart + match[2].length
  return {
    before: markdown.slice(0, sectionStart),
    section: match[2],
    after: markdown.slice(sectionEnd),
  }
}

function stripRowsFromSection(section, referenced) {
  const stripped = []
  const keptLines = []
  for (const line of section.split('\n')) {
    const rowMatch = line.match(FIXTURE_TABLE_ROW)
    if (rowMatch && !referenced.has(rowMatch[1])) {
      stripped.push(rowMatch[1])
      continue
    }
    keptLines.push(line)
  }
  return { sectionAfter: keptLines.join('\n'), stripped }
}

export function stripDeadFixtures(markdown) {
  if (typeof markdown !== 'string' || markdown.length === 0) {
    return { markdown: markdown ?? '', stripped: [] }
  }
  const parts = partitionSection(markdown)
  if (!parts) return { markdown, stripped: [] }
  if (/no additional fixtures required/i.test(parts.section)) {
    return { markdown, stripped: [] }
  }
  const referenced = collectReferences(parts.after)
  // Role-description plan mode: the phase4a contract now tells agents to
  // describe fixtures by role (not by ID) in action steps. When scenarios
  // contain zero fixture IDs we cannot tell which declared rows are "dead"
  // vs "role-referenced", so stripping any of them would destroy legitimate
  // setup data. Skip stripping entirely in that mode.
  if (referenced.size === 0) return { markdown, stripped: [] }
  const { sectionAfter, stripped } = stripRowsFromSection(parts.section, referenced)
  if (stripped.length === 0) return { markdown, stripped: [] }
  return { markdown: parts.before + sectionAfter + parts.after, stripped }
}
