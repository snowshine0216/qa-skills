// Pure: strip dead-fixture rows from a plan's ## Pre-Requisites tables.
//
// Dead fixture = declared as a table row in Pre-Requisites but never referenced
// elsewhere in the plan (i.e. no scenario uses it). BCIN-7624 regression — the
// phase4b → phase6 review loop did not auto-fix these advisories; this post-
// processor removes them mechanically before the draft is promoted.
//
// Task 3 (checklist 4, upstream fixture capability grammar, fix B1/B2): a fixture
// row may carry trailing `Fixture: NAME` / `Provides fixture capabilities: ...`
// annotation lines (see preRequisitesValidator.mjs — same grammar, delegated to
// lib/fixture-capabilities.mjs, never reimplemented here). Those annotation lines
// must share their row's fate: dead row -> its annotation lines are stripped too;
// live row -> its annotation lines always survive. Association is by the
// `Fixture:` line's OWN declared name (the "current" name in effect, mirroring
// parseQaPlan#parseFixtureCapabilities's association rule), not by mere adjacency
// to a table row.

import { parseFixtureLine, parseProvidesLine } from '../../../../../lib/fixture-capabilities.mjs'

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

// Pure: strip table rows, tracking which fixture name (if any) is currently
// "in scope" for trailing annotation lines. `currentFixture` is (re)established
// by each `Fixture:` line — independent of table-row adjacency, exactly like
// preRequisitesValidator's collectFixtureProvides — so a `Fixture:`/`Provides
// fixture capabilities:` pair is stripped or kept as a unit based on whether
// ITS OWN declared name is in `referenced`, not merely because it follows a
// dead/live row. An orphan `Provides` line (no preceding `Fixture:` in this
// section) has no name to judge and is always kept.
function stripRowsFromSection(section, referenced) {
  const stripped = []
  const keptLines = []
  let currentFixture = null
  for (const line of section.split('\n')) {
    const rowMatch = line.match(FIXTURE_TABLE_ROW)
    if (rowMatch) {
      if (!referenced.has(rowMatch[1])) {
        stripped.push(rowMatch[1])
      } else {
        keptLines.push(line)
      }
      continue
    }
    const fixtureLine = parseFixtureLine(line)
    if (fixtureLine) {
      currentFixture = fixtureLine.name
      if (!referenced.has(currentFixture)) continue
      keptLines.push(line)
      continue
    }
    const providesLine = parseProvidesLine(line)
    if (providesLine) {
      if (currentFixture !== null && !referenced.has(currentFixture)) continue
      keptLines.push(line)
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
