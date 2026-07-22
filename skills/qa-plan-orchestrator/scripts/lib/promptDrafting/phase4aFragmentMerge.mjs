// Exhaustive-4a shard-fragment splitting + Pre-Requisites/Common Setup block merging (item
// 003). Split out of phase4aShards.mjs in the batch-5 decomposition -- see phase4aAssembly.mjs
// for the composer that calls these in order.
const TABLE_ROW_RE = /^\s*\|/
const TABLE_SEP_RE = /^\s*\|[\s:-]+\|\s*$/

// Pure: split a fragment into its Pre-Requisites `### ` blocks, Common Setup `### ` blocks,
// and its remaining subcategory body. Sections are demarcated by `## ` headings; there is no
// heading marking the RETURN to the subcategory body, so a top-level (column-0) `- ` bullet
// encountered while inside prereq/setup mode is itself the return signal (a fragment's
// Pre-Requisites/Common Setup rows and CS-N steps are always indented; the subcategory tree's
// top bullets never are).
export function splitFragment(content) {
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
export function mergeNamedBlocks(blocks, sectionLabel) {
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
export function mergePreRequisiteBlocks(blocks) {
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
