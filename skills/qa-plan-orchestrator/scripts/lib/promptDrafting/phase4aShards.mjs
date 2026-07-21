// Pure exhaustive-4a shard planner + assembler (item 003, E-lane; RESCOPED item 005 — see
// below). No I/O — the orchestrator edge reads the ledger and writes the assembled draft.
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

// Pure: validates every phase4a shard agent result BEFORE assembly (item 003 fix round 1,
// finding 3 — hunter). `fragments = results.map(r => ({slug, content: r.output || ''}))`
// silently folded a failed/missing/empty shard into the assembled draft as an empty section —
// a whole ledger section could vanish unlogged. "Nothing may be dropped" applies here just as
// much as to one candidate scenario: any non-'completed' status, or a 'completed' result whose
// output is empty/whitespace-only, is a hard error naming the shard slug + agentId + error
// BEFORE any assembly is attempted. Fails on the first bad result found, in shard order.
export function validateShardResults(results, shards) {
  for (let i = 0; i < results.length; i += 1) {
    const r = results[i] || {}
    const slug = shards[i]?.slug
    const isEmpty = !r.output || String(r.output).trim() === ''
    if (r.status !== 'completed' || isEmpty) {
      const reason = r.status !== 'completed' ? `status=${r.status}` : 'output is empty'
      const errorSuffix = r.error ? ` — ${r.error}` : ''
      return { ok: false, error: `PHASE_4A_SHARD_FAILED (shard "${slug}", agent ${r.agentId}): ${reason}${errorSuffix}` }
    }
  }
  return { ok: true, error: null }
}

// Pure: rough per-shard candidate-row count for the defensive ceiling (finding 9) — counts
// candidate-shaped lines (a `- ` bulleted row, or a `| ... |` table data row, excluding
// separator rows and the shard's own `## ` heading line) anywhere in the shard's raw section
// content. Deliberately generic (not anchored to the literal "## Scenario Mapping Table"
// heading like countLedgerRows in runPhase.mjs) because a real coverage-ledger shard is a
// CATEGORY section (RD-Q4), not that mechanical table.
export function countShardCandidateRows(sectionContent) {
  const lines = String(sectionContent || '').split('\n').map((line) => line.trim())
  return lines.filter((line) => {
    if (!line) return false
    if (line.startsWith('##')) return false
    if (/^\|[\s\-:|]+\|$/.test(line)) return false   // table separator row
    return line.startsWith('- ') || line.startsWith('|')
  }).length
}

// Defensive warning threshold (finding 9, exported constant per the fix's instruction) — an
// estimated per-shard candidate volume above this is a loud warning + telemetry note, NEVER a
// truncation ("nothing may be dropped").
export const SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD = 200

// Pure: the estimated exhaustive-4a candidate volume for ONE shard — RECALIBRATED (item 005
// fix) to the relevance-scoped contract. The item-003 formula (rowCount * SUM of ALL per-axis
// value counts) modeled a full rows x every-declared-value cross product — the exact defect
// this fix removes (it projected ~364-2,912 candidates PER SHARD on the real BCIN-8337 ledger,
// ~6,600 total, against the plan's own ~150-250-candidate total scale assumption). The rescoped
// contract expands a dimension's values ONLY on the row(s) actually relevant to it, so no shard
// can know in advance how many of ITS rows carry that duty — the estimate is therefore additive,
// not multiplicative: each row contributes its own baseline candidate (rowCount), plus this
// shard's row-count-weighted SHARE of the total per-value duty across the whole drafting floor
// (`totalRowCount`, the ledger-row-value count from ALL drafting shards combined). A shard
// holding 20% of the floor's rows is estimated to carry ~20% of the total axis-value duty — a
// conservative ceiling, not an exact count (the real count is whatever the drafting agent
// authors). Omitting `totalRowCount` estimates this shard AS IF it were the whole floor
// (rowCount + every declared axis value) — the safe upper-bound default for a lone caller.
export function estimateShardCandidateCount(sectionContent, dimensions = [], totalRowCount) {
  const rowCount = countShardCandidateRows(sectionContent)
  const axisValueTotal = (dimensions || []).reduce((sum, d) => sum + (Array.isArray(d.values) ? d.values.length : 0), 0)
  const total = Number.isFinite(totalRowCount) && totalRowCount > 0 ? totalRowCount : rowCount
  const share = total > 0 ? rowCount / total : 0
  return rowCount + Math.ceil(share * axisValueTotal)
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

// Pure: assemble shard fragments into one candidate draft. header = { h1, metadataTable }.
// Union-merges `## Pre-Requisites` and `## Common Setup` across fragments (exact-content
// collisions de-dup; same-name/different-content collisions throw HALT_PHASE4A_SHARD_COLLISION);
// concatenates each fragment's remaining subcategory body. Returns { markdown, renames } (item
// 003 fix round 1, finding 4) — `renames` records every cross-shard title disambiguation this
// call performed (see disambiguateCrossShardTitles below); empty when nothing collided.
export function assemblePhase4aCandidateDraft(fragments, header) {
  const rawFrags = (fragments || []).map((f) => {
    const split = splitFragment(String(f.content || ''))
    return {
      slug: f.slug,
      body: split.body,
      preReqBlocks: split.preReqBlocks.map((b) => ({ ...b, slug: f.slug })),
      commonSetupBlocks: split.commonSetupBlocks.map((b) => ({ ...b, slug: f.slug })),
    }
  })
  const { frags, renames } = disambiguateCrossShardTitles(rawFrags)
  const { markdown: preReq, warnings } = mergePreRequisiteBlocks(frags.flatMap((f) => f.preReqBlocks))
  const commonSetup = mergeNamedBlocks(frags.flatMap((f) => f.commonSetupBlocks), 'Common Setup')
  const bodies = frags.map((f) => f.body.trim()).filter(Boolean)
  const parts = [header.h1, '', header.metadataTable]
  if (preReq) parts.push('', '## Pre-Requisites', preReq)
  if (commonSetup) parts.push('', '## Common Setup', commonSetup)
  parts.push('', bodies.join('\n\n'))
  const markdown = parts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
  return { markdown, renames, warnings }
}

// Pure: every SCENARIO-level bullet's tag-stripped title within a fragment BODY, in document
// order. Pre-Requisites/Common Setup blocks are not candidate scenarios, so this only looks at
// `.body` (already split out by splitFragment).
function extractFragmentScenarioTitles(body) {
  const titles = []
  for (const line of body.split('\n')) {
    const m = line.match(BULLET_RE)
    if (!m) continue
    const rest = line.slice(m[0].length)
    if (!isScenarioLine(rest)) continue
    titles.push(stripPriorityTag(rest))
  }
  return titles
}

// Pure-ish (reads the shared usedTitles registry): the first available disambiguated title for
// `base` — `base` itself when free, else `base (2)`, `base (3)`, ... deterministic ordinal
// until unique (item 003 fix round 2, finding 3).
function nextAvailableTitle(base, usedTitles) {
  if (!usedTitles.has(base)) return base
  for (let n = 2; ; n += 1) {
    const candidate = `${base} (${n})`
    if (!usedTitles.has(candidate)) return candidate
  }
}

// Renames every SCENARIO-level occurrence of `oldTitle` in `body`, PER OCCURRENCE (item 003
// fix round 2, finding 3): each occurrence draws its own unique final title from
// nextAvailableTitle — so intra-shard duplicates of a colliding title get DISTINCT ordinals
// instead of identical renames that stay just as ambiguous. The suffix is appended to the
// whole bullet line (tag + original title untouched, purely additive). Records one
// { from, to, shard } row per occurrence into `renames` and claims each final title in
// `usedTitles` (both caller-owned accumulators, scoped to one assembly call).
function renameCollidingOccurrences(body, oldTitle, slug, usedTitles, renames) {
  const lines = body.split('\n').map((line) => {
    const m = line.match(BULLET_RE)
    if (!m) return line
    const rest = line.slice(m[0].length)
    if (!isScenarioLine(rest) || stripPriorityTag(rest) !== oldTitle) return line
    const to = nextAvailableTitle(`${oldTitle} — ${slug}`, usedTitles)
    usedTitles.add(to)
    renames.push({ from: oldTitle, to, shard: slug })
    return `${line}${to.slice(oldTitle.length)}`
  })
  return lines.join('\n')
}

// Pure: cross-shard scenario-title collision disambiguation (item 003 fix round 1, finding 4 —
// adversarial 2; hardened in fix round 2, finding 3). Each exhaustive-4a shard only enforces
// INTRA-shard title uniqueness (its own drafting contract, checked elsewhere by parse-lint) —
// it has no visibility into sibling shards' titles, so the SAME title appearing in two
// different shards is an expected outcome of parallel drafting, not a shard's contract
// violation. Left unresolved, it crashes phase 4c's findScenarioBlock
// (REFINE_APPLY_AMBIGUOUS_TITLE) the moment compress tries to locate either block by title.
// Deterministically renames every LATER (by fragment/shard order) occurrence by appending
// " — <section slug>" — and (round 2) RE-CHECKS each rename against the FULL title set (every
// native title across all shards + every rename already assigned): a residual collision (e.g.
// section slug "grid" colliding with a native "T — grid" that legitimately uses the prescribed
// " — <value>" suffix convention) takes a deterministic ordinal " (2)", " (3)", ... until
// unique, and intra-shard duplicates of a colliding title get DISTINCT ordinals. One
// { from, to, shard } row is recorded per renamed OCCURRENCE. A duplicate confined WITHIN one
// shard (never colliding cross-shard) is intentionally left alone — that shard's own contract
// violation, not this fix's job (its own parse-lint / uniqueness check is the backstop).
function disambiguateCrossShardTitles(frags) {
  const usedTitles = new Set(frags.flatMap((f) => extractFragmentScenarioTitles(f.body)))
  const firstShardForTitle = new Map()
  const renames = []
  const nextFrags = frags.map((f) => {
    const titlesInThisShard = [...new Set(extractFragmentScenarioTitles(f.body))]
    let body = f.body
    for (const title of titlesInThisShard) {
      if (!firstShardForTitle.has(title)) {
        firstShardForTitle.set(title, f.slug)
        continue
      }
      body = renameCollidingOccurrences(body, title, f.slug, usedTitles, renames)
    }
    return { ...f, body }
  })
  return { frags: nextFrags, renames }
}

// Pure: split a fragment into its Pre-Requisites `### ` blocks, Common Setup `### ` blocks,
// and its remaining subcategory body. Sections are demarcated by `## ` headings; there is no
// heading marking the RETURN to the subcategory body, so a top-level (column-0) `- ` bullet
// encountered while inside prereq/setup mode is itself the return signal (a fragment's
// Pre-Requisites/Common Setup rows and CS-N steps are always indented; the subcategory tree's
// top bullets never are).
function splitFragment(content) {
  const lines = content.split('\n')
  const preReqBlocks = []
  const commonSetupBlocks = []
  const body = []
  let mode = 'body'   // 'body' | 'prereq' | 'setup'
  let block = null
  const flush = () => { if (block) { (mode === 'prereq' ? preReqBlocks : commonSetupBlocks).push(block); block = null } }
  const isTopLevelBodyBullet = (line) => /^-\s/.test(line)
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+?)\s*$/)
    if (h2) {
      flush()
      const name = h2[1].trim().toLowerCase()
      mode = name === 'pre-requisites' ? 'prereq' : name === 'common setup' ? 'setup' : 'body'
      continue
    }
    if (mode !== 'body' && isTopLevelBodyBullet(line)) {
      flush()
      mode = 'body'
    }
    if (mode === 'body') { body.push(line); continue }
    const h3 = line.match(/^###\s+(.+?)\s*$/)
    if (h3) { flush(); block = { name: h3[1].trim(), lines: [line] } }
    else if (block) block.lines.push(line)
  }
  flush()
  return { preReqBlocks, commonSetupBlocks, body: body.join('\n') }
}

// Pure: union `### `-named blocks by name. Identical content de-dups; same name + different
// content throws. Preserves first-seen order. Used for Common Setup, where a `### CS-N`
// block is an atomic setup script — two shards declaring the SAME CS-N id with DIFFERENT
// steps is genuinely ambiguous (which steps run?), so it fails loud rather than guessing.
function mergeNamedBlocks(blocks, sectionLabel) {
  const byName = new Map()
  const order = []
  for (const b of blocks) {
    const key = b.name
    const content = b.lines.join('\n').trimEnd()
    if (!byName.has(key)) { byName.set(key, content); order.push(key) }
    else if (byName.get(key) !== content) {
      throw new Error(`HALT_PHASE4A_SHARD_COLLISION: two shards declare "### ${key}" under ## ${sectionLabel} with different content — cannot silently overwrite`)
    }
  }
  if (order.length === 0) return ''
  return order.map((k) => byName.get(k)).join('\n')
}

// Pure: union `### `-named Pre-Requisites blocks (fixture tables) at ROW granularity —
// distinct from Common Setup's whole-block dedup-or-halt. Two shards independently
// declaring the SAME heading (e.g. "### Test Users") with DIFFERENT fixture rows is the
// expected multi-shard case (each shard needs a different fixture) and must UNION, not
// collide. The collision unit here is the individual fixture row's first cell (the
// fixture name): two shards declaring the SAME fixture name with a DIFFERENT row is the
// genuine "fixture-name collision" (criterion 6) and fails loud. Falls back to whole-block
// dedup-or-halt for a non-table block (no `|`-rows to union at). Returns { markdown, warnings }
// (item 003 fix round 1, finding 11) — warnings collects every fixture-name's header-
// consistency advisory (see mergeFixtureGroup).
function mergePreRequisiteBlocks(blocks) {
  const byName = new Map()
  const order = []
  for (const b of blocks) {
    if (!byName.has(b.name)) { byName.set(b.name, []); order.push(b.name) }
    byName.get(b.name).push(b)
  }
  const warnings = []
  const rendered = order.map((name) => {
    const { markdown, warning } = mergeFixtureGroup(name, byName.get(name))
    if (warning) warnings.push(warning)
    return markdown
  })
  return { markdown: rendered.join('\n'), warnings }
}

// TABLE_ROW_RE / TABLE_SEP_RE are declared once, near the top of the file (shared with the item
// 005 shard-planning table parsing above).

// Pure: returns { markdown, warning }. Item 003 fix round 1, finding 11 (code review note +
// adversarial 2b): this used to ALWAYS take blocks[0]'s header+separator rows, silently
// assuming every shard's repeat table for the SAME fixture name shares an identical header
// shape — a shard declaring DIFFERENT columns for the same fixture name was silently ignored
// (its rows would render under the wrong header with no signal anything was off). Now compares
// every block's header+separator to the first's; on a mismatch, emits a loud advisory warning
// naming the fixture + every diverging shard while STILL keeping the first shard's header
// (never silently overwritten, and never a hard failure — this is advisory, unlike the
// per-row fixture-name collision below, which is a genuine ambiguity).
function mergeFixtureGroup(name, blocks) {
  const contentLines = blocks.flatMap((b) => b.lines.slice(1))
  const isTable = contentLines.length > 0 && contentLines.every((l) => !l.trim() || TABLE_ROW_RE.test(l))
  if (!isTable) return { markdown: mergeWholeBlock(name, blocks), warning: null }

  const headRows = blocks[0].lines.slice(1, 3)
  const headKey = headRows.join('\n')
  const divergentShards = blocks.slice(1).filter((b) => b.lines.slice(1, 3).join('\n') !== headKey).map((b) => b.slug)
  const warning = divergentShards.length > 0
    ? `Fixture "${name}": header/separator rows differ across shards (${blocks[0].slug} vs ${divergentShards.join(', ')}) — keeping ${blocks[0].slug}'s header.`
    : null

  const rowsByKey = new Map()
  const rowOrder = []
  for (const b of blocks) {
    const dataRows = b.lines.slice(3)
    for (const row of dataRows) {
      if (!row.trim() || TABLE_SEP_RE.test(row)) continue
      const key = firstTableCell(row)
      if (!rowsByKey.has(key)) { rowsByKey.set(key, row); rowOrder.push(key) }
      else if (rowsByKey.get(key) !== row) {
        throw new Error(`HALT_PHASE4A_SHARD_COLLISION: two shards declare fixture "${key}" under ### ${name} with different content — cannot silently overwrite`)
      }
    }
  }
  return { markdown: [`### ${name}`, ...headRows, ...rowOrder.map((k) => rowsByKey.get(k))].join('\n'), warning }
}

function mergeWholeBlock(name, blocks) {
  const seen = new Set(blocks.map((b) => b.lines.join('\n').trimEnd()))
  if (seen.size > 1) {
    throw new Error(`HALT_PHASE4A_SHARD_COLLISION: two shards declare "### ${name}" under ## Pre-Requisites with different content — cannot silently overwrite`)
  }
  return blocks[0].lines.join('\n').trimEnd()
}

function firstTableCell(row) {
  const cells = row.split('|').map((c) => c.trim())
  return cells.find((c) => c !== '') || row.trim()
}
