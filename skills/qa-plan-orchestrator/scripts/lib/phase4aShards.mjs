// Pure exhaustive-4a shard planner + assembler (item 003, E-lane). No I/O — the orchestrator
// edge reads the ledger and writes the assembled draft.
import { BULLET_RE, isScenarioLine, stripPriorityTag } from './scenarioBlockEngine.mjs'

// Pure: one deterministic shard per ledger `## ` top-level section, document order.
// (Judgment call: the spec says "one shard per ledger top-level section"; a `## ` heading
// is that unit. Metadata sections yield near-empty fragments the assembler unions harmlessly.)
export function planPhase4aShards(ledgerContent) {
  const lines = String(ledgerContent || '').split('\n')
  const raw = []
  let current = null
  for (const line of lines) {
    const m = line.match(/^##\s+(.+?)\s*$/)
    if (m) {
      if (current) raw.push(current)
      current = { heading: m[1].trim(), lines: [line] }
    } else if (current) {
      current.lines.push(line)
    }
  }
  if (current) raw.push(current)
  return dedupeSlugs(raw.map((s) => ({ slug: slugify(s.heading), heading: s.heading, sectionContent: s.lines.join('\n') })))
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

// Pure: the estimated exhaustive-4a candidate volume for ONE shard — rowCount * (SUM of
// per-axis value counts, additive across axes per the exhaustive-drafting contract: "one
// candidate scenario per ledger row per spine dimension value, PER REPEATED AXIS id... NO
// value x surface cross-product"). A shard with 5 rows and 2 axes of 10 values each estimates
// 5 * (10 + 10) = 100 candidates — the "10 values x 2 axes per row" explosion the finding warns
// about. This is an estimate for the warning signal only; the real count is whatever the
// drafting agent actually authors.
export function estimateShardCandidateCount(sectionContent, dimensions = []) {
  const rowCount = countShardCandidateRows(sectionContent)
  const axisValueTotal = (dimensions || []).reduce((sum, d) => sum + (Array.isArray(d.values) ? d.values.length : 0), 0)
  return rowCount * axisValueTotal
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

const TABLE_ROW_RE = /^\s*\|/
const TABLE_SEP_RE = /^\s*\|[\s:-]+\|\s*$/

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
