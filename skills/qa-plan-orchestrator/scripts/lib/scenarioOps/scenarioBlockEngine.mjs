// Pure scenario-block engine: block-location + edit primitives shared by refine.mjs's
// --refine apply and phase 4c's applyCompressGroups (item 003, criterion 7). MOVED
// verbatim out of refine.mjs (they were module-private there); refine.mjs now imports
// them and its existing snapshot/apply tests are the no-behaviour-change regression guard.
export const BULLET_RE = /^(\s*)[-*] /

// leading wins if both present; trailing tag left in title — pinned by test
export const PRIORITY_TAG_RE = /^\s*<P\d+>\s*|\s*<P\d+>\s*$/i

// Pure: title comparison ignores the <P#> tag (leading or trailing).
export function stripPriorityTag(text) {
  return String(text || '').replace(PRIORITY_TAG_RE, '').trim()
}

// Pure: true when a bullet line's text (marker already stripped) is a SCENARIO-level
// line, not a category/subcategory/step line. The only reliable marker is the <P#> tag.
export function isScenarioLine(text) {
  return PRIORITY_TAG_RE.test(text)
}

// Pure: 0-based indices of every SCENARIO-level line whose tag-stripped text equals the
// tag-stripped `title`.
export function matchingScenarioLines(lines, title) {
  const target = stripPriorityTag(title)
  const matches = []
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(BULLET_RE)
    if (!m) continue
    const rest = lines[i].slice(m[0].length)
    if (!isScenarioLine(rest) || stripPriorityTag(rest) !== target) continue
    matches.push(i)
  }
  return matches
}

// Pure: the block spanned by the bullet at line index `i` — from that line through every
// following line indented deeper than it (relative-indent scan).
export function scenarioBlockBounds(lines, i) {
  const indent = lines[i].match(BULLET_RE)[1].length
  let end = i + 1
  while (end < lines.length) {
    const mn = lines[end].match(BULLET_RE)
    if (mn && mn[1].length <= indent) break
    end += 1
  }
  return { start: i, end }
}

// Pure: locates a scenario's block by exact (tag-stripped) title match, restricted to
// scenario-LEVEL lines only. Throws REFINE_APPLY_AMBIGUOUS_TITLE when the tag-stripped
// title matches more than one scenario line.
export function findScenarioBlock(lines, title) {
  const matches = matchingScenarioLines(lines, title)
  if (matches.length > 1) {
    const lineNos = matches.map((i) => i + 1).join(', ')
    throw new Error(`REFINE_APPLY_AMBIGUOUS_TITLE: scenario_title "${title}" (stripped: "${stripPriorityTag(title)}") matched ${matches.length} baseline scenario lines at lines ${lineNos} — cannot disambiguate`)
  }
  if (matches.length === 0) return null
  return scenarioBlockBounds(lines, matches[0])
}

export function isSameTitleSupersede(d) {
  if (!d || d.disposition !== 'supersede') return false
  return stripPriorityTag(d.target_title) === stripPriorityTag(d.scenario_title)
}

export function replaceScenarioBody(lines, title, bodyLines) {
  const block = findScenarioBlock(lines, title)
  if (!block) {
    throw new Error(`REFINE_APPLY_NO_MATCH: scenario_title "${title}" (supersede) matched no baseline scenario block`)
  }
  return [...lines.slice(0, block.start + 1), ...bodyLines, ...lines.slice(block.end)]
}

// Pure: removes one merge-into/supersede scenario's block. A scenario_title matching no
// baseline block is a fatal error, never a silent no-op.
export function removeScenarioBlock(lines, d) {
  const block = findScenarioBlock(lines, d.scenario_title)
  if (!block) {
    throw new Error(`REFINE_APPLY_NO_MATCH: scenario_title "${d.scenario_title}" (${d.disposition}) matched no baseline scenario block`)
  }
  return [...lines.slice(0, block.start), ...lines.slice(block.end)]
}

// Pure: the baseline's actual category indent — the minimum indent among ALL its bullet
// lines. Falls back to 0 for a baseline with no bullets yet.
export function computeBaseIndent(lines) {
  const indents = lines.map((l) => l.match(BULLET_RE)).filter(Boolean).map((m) => m[1].length)
  return indents.length ? Math.min(...indents) : 0
}
