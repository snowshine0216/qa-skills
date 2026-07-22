// Exhaustive-4a shard PLANNING (item 003, E-lane; RESCOPED item 005 -- see below). Assembly lives in phase4aAssembly.mjs (+ phase4aFragmentMerge.mjs / phase4aTitleDisambiguation.mjs); estimation in phase4aShardEstimate.mjs. No I/O -- the orchestrator edge reads the ledger.
import { BULLET_RE, isScenarioLine, stripPriorityTag } from '../scenarioOps/scenarioBlockEngine.mjs'

// Item 005 fix (live BCIN-8337 defect): the item-003 spec's "one shard per ledger `## `
// top-level section" was a literal reading of "sharded by coverage-ledger section" that, on
// the REAL phase-3 new-format ledger (19 sections, mostly prose/bookkeeping — Feature Summary,
// Source Inventory, Scenario Mapping Table, Coverage Distribution Summary, Explicit
// Exclusions...), turned every prose section into its own exhaustive-drafting shard. Each shard
// was then told "for EVERY ledger row in your section, author ONE candidate per spine dimension
// value, per repeated axis id" — a rows x ALL-declared-values cross-product with no rows to
// draft from in a prose section, and an explosive one where rows existed (~6,600 candidates
// projected across shards vs the plan's own ~150-250-candidate scale assumption). The floor for
// exhaustive drafting is the ledger's SCENARIO-BEARING rows (Scenario Units: S1..Sn map 1:1 to
// Mandatory Coverage Candidates' C-rows with zero orphans on the real ledger), not every `## `
// heading. This refines the item-003 "one shard per section" judgment call: a DRAFTING shard is
// now a row-range of an ALLOWLISTED scenario-bearing section, not an arbitrary heading; prose
// sections are still readable CONTEXT (the shard prompt already points at the full ledger path)
// but are never sharded.
export const PHASE4A_PRIMARY_DRAFTING_SLUG = 'scenario-units'
// Included ONLY when the ledger's Acceptance-Criteria-Traceability rows are not fully subsumed
// by Scenario Units (an AC row whose scenario_unit_ids resolve to no S-row is an ORPHAN ledger
// row with no other representation — dropping it would silently lose a row, forbidden by
// "nothing may be dropped"). On the real BCIN-8337 ledger every AC row maps to S-rows (AC1 ->
// S1,S4; AC2 -> S22; AC3-5 -> S23), so Scenario Units alone is the floor there.
export const PHASE4A_CONDITIONAL_DRAFTING_SLUG = 'acceptance-criteria-traceability'

// Row-range shard sizing: 3-6 balanced, deterministic shards per drafting section (keeps the
// item-003 parallelism goal without the one-shard-per-prose-heading explosion).
export const PHASE4A_MIN_SHARD_COUNT = 3
export const PHASE4A_MAX_SHARD_COUNT = 6
export const PHASE4A_TARGET_ROWS_PER_SHARD = 8

const TABLE_ROW_RE = /^\s*\|/
const TABLE_SEP_RE = /^\s*\|[\s:-]+\|\s*$/

// Pure: split ledgerContent into raw `## ` top-level sections, document order, heading line
// included at lines[0]. Internal — callers get shards via planPhase4aShards, not raw sections.
function parseLedgerTopSections(ledgerContent) {
  const lines = String(ledgerContent || '').split('\n')
  const sections = []
  let current = null
  for (const line of lines) {
    const m = line.match(/^##\s+(.+?)\s*$/)
    if (m) {
      if (current) sections.push(current)
      current = { heading: m[1].trim(), lines: [line] }
    } else if (current) {
      current.lines.push(line)
    }
  }
  if (current) sections.push(current)
  return sections
}

// Pure: minimal named-column markdown table parser scoped to a section's body lines (heading
// line already excluded by the caller). Header row defines column keys verbatim (ledger authors
// its own column names); the separator row is skipped; each data row becomes a { column: cell }
// record. Returns [] for a non-table body (fewer than 2 `|`-prefixed lines).
function parseMarkdownTable(bodyLines) {
  const tableLines = bodyLines.filter((l) => TABLE_ROW_RE.test(l))
  if (tableLines.length < 2) return []
  const columns = splitTableCells(tableLines[0])
  return tableLines.slice(2).filter((l) => !TABLE_SEP_RE.test(l)).map((line) => {
    const cells = splitTableCells(line)
    return Object.fromEntries(columns.map((col, i) => [col, cells[i] !== undefined ? cells[i] : '']))
  })
}

function splitTableCells(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((c) => c.trim())
}

// Pure: reads a parseMarkdownTable row's cell by column name, tolerant of header-casing drift.
// parseMarkdownTable keys every row object with the header cell VERBATIM (the ledger authors its
// own column names) — a phase-3 drafting agent that spells the "copy the column shape verbatim"
// header as `ID`/`Scenario ID` instead of the worked example's lowercase `id` would otherwise make
// an exact-key lookup silently return undefined for every row (ship-review finding).
function readCell(row, columnName) {
  if (Object.prototype.hasOwnProperty.call(row, columnName)) return row[columnName]
  const lower = columnName.toLowerCase()
  const matchKey = Object.keys(row).find((k) => k.toLowerCase() === lower)
  return matchKey !== undefined ? row[matchKey] : undefined
}

// Pure: every Acceptance-Criteria-Traceability row (if that section is present) whose
// `scenario_unit_ids` column names no id present in the Scenario Units table — an orphan AC row
// with no S-row backing it. [] when there is no AC section, or every AC row resolves to >=1
// S-row (the common case — see PHASE4A_CONDITIONAL_DRAFTING_SLUG doc comment).
function findOrphanAcceptanceCriteriaRows(sections) {
  const scenarioSection = sections.find((s) => slugify(s.heading) === PHASE4A_PRIMARY_DRAFTING_SLUG)
  const acSection = sections.find((s) => slugify(s.heading) === PHASE4A_CONDITIONAL_DRAFTING_SLUG)
  if (!acSection) return []
  const scenarioIds = new Set(parseMarkdownTable(scenarioSection ? scenarioSection.lines.slice(1) : []).map((r) => readCell(r, 'id')))
  return parseMarkdownTable(acSection.lines.slice(1)).filter((row) => {
    const ids = String(readCell(row, 'scenario_unit_ids') || '').split(/[,;]/).map((s) => s.trim()).filter(Boolean)
    return ids.length === 0 || !ids.some((id) => scenarioIds.has(id))
  })
}

// Pure: the allowlist of section slugs eligible to become exhaustive-drafting shards for THIS
// ledger — always the primary (Scenario Units); the conditional (Acceptance-Criteria-
// Traceability) joins only when it has an orphan row (see findOrphanAcceptanceCriteriaRows).
function resolveDraftingAllowlist(sections) {
  const allow = new Set([PHASE4A_PRIMARY_DRAFTING_SLUG])
  if (findOrphanAcceptanceCriteriaRows(sections).length > 0) allow.add(PHASE4A_CONDITIONAL_DRAFTING_SLUG)
  return allow
}

// Pure: splits an allowlisted drafting section's body lines (heading excluded) into
// { headerLines, rows }. A markdown-table section (Scenario Units) yields headerLines = [header,
// separator] and rows = the data rows (what gets chunked into row-range shards); a bullet-only
// section yields headerLines = [] and rows = each top-level `- ` bullet line.
function splitSectionRows(bodyLines) {
  const tableLines = bodyLines.filter((l) => TABLE_ROW_RE.test(l))
  if (tableLines.length >= 2) {
    return { headerLines: tableLines.slice(0, 2), rows: tableLines.slice(2).filter((l) => !TABLE_SEP_RE.test(l)) }
  }
  return { headerLines: [], rows: bodyLines.filter((l) => /^-\s/.test(l)) }
}

// Pure: rows.length -> shard count, clamped to [MIN, MAX] by a target rows-per-shard — keeps the
// item-003 parallelism goal (3-6 balanced shards) without one shard per row or per heading.
function computeShardCount(rowCount) {
  const byTarget = Math.ceil(rowCount / PHASE4A_TARGET_ROWS_PER_SHARD)
  return Math.min(PHASE4A_MAX_SHARD_COUNT, Math.max(PHASE4A_MIN_SHARD_COUNT, byTarget))
}

// Pure: splits `items` into up to `n` balanced, deterministic, non-empty chunks (remainder rows
// go to the FIRST chunks, so sizes differ by at most one). Never over-shards past items.length —
// empty chunks are dropped, so e.g. chunkEvenly(2 items, 3) yields exactly 2 chunks.
function chunkEvenly(items, n) {
  const base = Math.floor(items.length / n)
  const extra = items.length % n
  const chunks = []
  let idx = 0
  for (let i = 0; i < n; i += 1) {
    const size = base + (i < extra ? 1 : 0)
    if (size > 0) chunks.push(items.slice(idx, idx + size))
    idx += size
  }
  return chunks
}

// Pure: one allowlisted drafting section -> 1..N deterministic row-range shards. A section with
// no candidate-shaped rows still yields exactly one (whole-section) shard so nothing silently
// vanishes.
function shardSection(section) {
  const { headerLines, rows } = splitSectionRows(section.lines.slice(1))
  if (rows.length === 0) {
    return [{ heading: section.heading, sectionContent: section.lines.join('\n') }]
  }
  const chunks = chunkEvenly(rows, computeShardCount(rows.length))
  return chunks.map((chunk, i) => {
    const heading = chunks.length > 1 ? `${section.heading} (part ${i + 1} of ${chunks.length})` : section.heading
    return { heading, sectionContent: [`## ${heading}`, '', ...headerLines, ...chunk].join('\n') }
  })
}

// Pure: the deterministic, ordered list of exhaustive-4a drafting shards for this ledger — one
// or more row-range shards per allowlisted scenario-bearing section (item 005 fix; see the
// module doc comment above). HALTS LOUDLY (never silently shards prose) when the ledger has
// none of the allowlisted sections.
export function planPhase4aShards(ledgerContent) {
  const sections = parseLedgerTopSections(ledgerContent)
  const allowlist = resolveDraftingAllowlist(sections)
  const draftingSections = sections.filter((s) => allowlist.has(slugify(s.heading)))
  if (draftingSections.length === 0) {
    const found = sections.map((s) => slugify(s.heading)).join(', ') || '(none)'
    throw new Error(
      `HALT_PHASE4A_NO_DRAFTING_SECTION: none of the allowlisted scenario-bearing sections ` +
      `(${[...allowlist].join(', ')}) were found in the coverage ledger — refusing to shard its ` +
      `prose sections (found: ${found})`
    )
  }
  const shards = draftingSections.flatMap((section) => shardSection(section))
  return dedupeSlugs(shards.map((s) => ({ slug: slugify(s.heading), heading: s.heading, sectionContent: s.sectionContent })))
}

function slugify(heading) {
  const s = String(heading || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return s || 'section'
}

function dedupeSlugs(shards) {
  const seen = new Map()
  return shards.map((s) => {
    const n = (seen.get(s.slug) || 0) + 1
    seen.set(s.slug, n)
    return n === 1 ? s : { ...s, slug: `${s.slug}-${n}` }
  })
}
