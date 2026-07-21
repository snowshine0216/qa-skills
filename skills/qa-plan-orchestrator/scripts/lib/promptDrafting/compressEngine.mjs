// Pure phase-4c compress engine (item 003). Group formation, disposition apply, and the
// post-compress budget telemetry live here; the block-location/edit primitives are reused
// from scenarioBlockEngine.mjs. No I/O — the orchestrator edge reads/writes.
import { findScenarioBlock, removeScenarioBlock, stripPriorityTag, BULLET_RE } from '../scenarioOps/scenarioBlockEngine.mjs'
import { countScenarioTags, classifyBudgetBand } from './priorityBudget.mjs'

const COMPRESS_DISPOSITIONS = new Set(['merge', 'keep-separate'])

// Pure: JSON-schema validation for ONE qa-compress group disposition (criterion 8). Runs
// BEFORE any apply, so a malformed agent output fails loudly with the draft untouched.
export function validateCompressDispositionShape(json) {
  if (!json || typeof json !== 'object') return { ok: false, errors: ['compress disposition must be an object'] }
  const errors = []
  if (!String(json.group_id || '').trim()) errors.push('group_id is required')
  if (!COMPRESS_DISPOSITIONS.has(json.disposition)) errors.push(`disposition "${json.disposition}" is not one of merge|keep-separate`)
  if (!String(json.reason || '').trim()) errors.push('reason is required')
  if (json.disposition === 'merge') {
    if (!String(json.survivor_title || '').trim()) errors.push('survivor_title is required for disposition "merge"')
    if (!Array.isArray(json.merged_titles) || json.merged_titles.length === 0) errors.push('merged_titles[] (non-empty) is required for disposition "merge"')
    if (!String(json.iterated_dimension || '').trim()) errors.push('iterated_dimension is required for disposition "merge"')
    if (!Array.isArray(json.iterated_values) || json.iterated_values.length === 0) errors.push('iterated_values[] (non-empty) is required for disposition "merge"')
    if (json.new_applies_to !== undefined && !Array.isArray(json.new_applies_to)) errors.push('new_applies_to must be an array when present')
  }
  return { ok: errors.length === 0, errors }
}

// Pure: parses ONE qa-compress agent result into its disposition JSON, or returns a
// descriptive error naming the agent's identity (item 003 fix round 1, finding 3 — hunter).
// A bare `JSON.parse` on a malformed/failed agent output previously surfaced as a generic
// SyntaxError (or crashed on `r.output` being empty) with no way to tell WHICH qa-compress
// agent produced it. Checked BEFORE any parse attempt: a non-'completed' result (or missing
// output) is reported as an agent failure, not a parse failure.
export function parseCompressDispositionResult(r) {
  if (r.status !== 'completed' || !r.output) {
    const errorSuffix = r.error ? ` — ${r.error}` : ''
    return { ok: false, error: `PHASE_4C_AGENT_FAILED (${r.agentId}): status=${r.status}${errorSuffix}` }
  }
  try {
    return { ok: true, json: JSON.parse(r.output) }
  } catch (err) {
    const agentErrorSuffix = r.error ? ` (agent error: ${r.error})` : ''
    return { ok: false, error: `PHASE_4C_INVALID_DISPOSITION (${r.agentId}): failed to parse JSON output — ${err.message}${agentErrorSuffix}` }
  }
}

// Pure: validates that a `merge` disposition's survivor_title + every merged_titles entry are
// actual members of the group the qa-compress agent was given (item 003 fix round 1, finding 8
// — adversarial 3). validateCompressDispositionShape checks SHAPE only, never membership — an
// agent hallucinating a title from OUTSIDE its own group would otherwise silently target the
// wrong scenario block elsewhere in the draft (or throw an unrelated
// REFINE_APPLY_AMBIGUOUS_TITLE deep inside applyCompressGroups with no mention of the real
// cause). Sibling check: needs the ORIGINAL group's member list, which the shape validator
// doesn't receive. Comparison is tag-stripped (titles may carry a leading/trailing `<P#>`).
export function validateCompressDispositionMembership(disposition, group) {
  if (disposition.disposition !== 'merge') return { ok: true, errors: [] }
  const memberSet = new Set((group?.members || []).map((t) => stripPriorityTag(t)))
  const groupId = group?.gid ?? disposition.group_id
  const errors = []
  if (!memberSet.has(stripPriorityTag(disposition.survivor_title))) {
    errors.push(`survivor_title "${disposition.survivor_title}" is not a member of group ${groupId}`)
  }
  for (const title of disposition.merged_titles || []) {
    if (!memberSet.has(stripPriorityTag(title))) {
      errors.push(`merged_titles entry "${title}" is not a member of group ${groupId}`)
    }
  }
  return { ok: errors.length === 0, errors }
}

export const COMPRESS_GROUP_THRESHOLD = 0.8

// Pure: connected components (size >= 2) over the mechanical duplicate-pair graph. Groups
// are advisory hints — the qa-compress agent is authoritative on the steps-identical rule.
// Deterministic: nodes ordered by first appearance; component members sorted by that order.
export function groupDuplicateCandidates(pairs) {
  const adj = new Map()
  const order = []
  const touch = (t) => { if (!adj.has(t)) { adj.set(t, new Set()); order.push(t) } }
  for (const { a, b } of pairs || []) { touch(a); touch(b); adj.get(a).add(b); adj.get(b).add(a) }
  const idx = new Map(order.map((t, i) => [t, i]))
  const seen = new Set()
  const groups = []
  for (const start of order) {
    if (seen.has(start)) continue
    const stack = [start]
    const comp = []
    seen.add(start)
    while (stack.length) {
      const node = stack.pop()
      comp.push(node)
      for (const nb of adj.get(node)) if (!seen.has(nb)) { seen.add(nb); stack.push(nb) }
    }
    if (comp.length >= 2) groups.push(comp.sort((x, y) => idx.get(x) - idx.get(y)))
  }
  return groups
}

const ITERATES_LINE_RE = /^(\s*)([-*])\s*Iterates:\s*/i
const APPLIES_TO_LINE_RE = /^(\s*)([-*])\s*Applies to:\s*/i

// Pure: apply every `merge` disposition. Survivor edits happen in-place first (line-count
// preserved), then merged blocks are removed by exact title. Emits one audit row per merged
// candidate (existing coveragePreservationAudit schema: merged-into, target = survivor).
// removed_title/target_title are recorded TAG-STRIPPED — validateDraftCoveragePreservation's
// auditedRemovals() keys off parseDraftScenarioEntries' tag-stripped `.title`
// (qaPlanValidators.mergeAware.test.mjs pins this), so a verbatim-with-<P#> removed_title would
// silently fail to match and turn every real merge into an unaudited "silent coverage regression".
export function applyCompressGroups(candidateDraft, groupDispositions) {
  const merges = (groupDispositions || []).filter((d) => d.disposition === 'merge')
  let lines = candidateDraft.split('\n')
  for (const g of merges) lines = rewriteSurvivorIterates(lines, g)
  // Item 003 fix round 1 (finding 5): new_applies_to is documented in the qa-compress agent
  // contract and shape-validated, but was never actually applied. Rewrite the survivor's
  // `Applies to:` line to the agent-supplied list — analogous to the Iterates rewrite above —
  // ONLY when the agent actually supplied one (optional field; absent -> untouched).
  for (const g of merges) if (Array.isArray(g.new_applies_to) && g.new_applies_to.length > 0) lines = rewriteSurvivorAppliesTo(lines, g)
  const removed = []
  for (const g of merges) {
    const survivor = stripPriorityTag(g.survivor_title)
    for (const title of g.merged_titles || []) {
      const strippedTitle = stripPriorityTag(title)
      if (strippedTitle === survivor) continue
      lines = removeScenarioBlock(lines, { scenario_title: title, disposition: 'merged-into' })
      removed.push({ removed_title: strippedTitle, disposition: 'merged-into', target_title: survivor, reason: g.reason })
    }
  }
  return { plan: lines.join('\n'), auditSidecar: { round: 'phase4c', removed } }
}

// Pure (item 003 fix round 1, finding 10 — adversarial 7): the metadata-line search range for a
// scenario block — the CONTIGUOUS run of immediate-child bullets (exactly one indent level
// deeper than the scenario title) starting right after the title, for as long as each one is
// itself an Applies-to/Iterates-shaped line. The Steps section begins at the first immediate
// child that is neither (or the block simply has no metadata yet) — bullets at ANY other depth,
// or past that point, are never candidates. Constrains rewriteSurvivorIterates/
// rewriteSurvivorAppliesTo to this position so a deeply-nested STEP line whose own text
// coincidentally reads "Iterates: <dimension> = ..." (or "Applies to: ...") is never mistaken
// for the real metadata line — ITERATES_LINE_RE/APPLIES_TO_LINE_RE previously matched ANY line
// in the whole block, at any depth.
function scenarioMetadataLineRange(lines, block) {
  const scenIndent = (lines[block.start].match(BULLET_RE) || [null, ''])[1].length
  const metaIndent = scenIndent + 4
  let end = block.start + 1
  while (end < block.end) {
    const m = lines[end].match(BULLET_RE)
    if (!m || m[1].length !== metaIndent) break
    if (!ITERATES_LINE_RE.test(lines[end]) && !APPLIES_TO_LINE_RE.test(lines[end])) break
    end += 1
  }
  return { start: block.start + 1, end, metaIndent }
}

// Pure: rewrite (or insert) the survivor's Iterates line for iterated_dimension to the value
// union, verbatim. Located within the survivor's METADATA position only (finding 10).
function rewriteSurvivorIterates(lines, g) {
  const block = findScenarioBlock(lines, g.survivor_title)
  if (!block) throw new Error(`HALT_PHASE4C_SURVIVOR_NOT_FOUND: survivor_title "${g.survivor_title}" (group ${g.group_id}) matched no candidate scenario block`)
  const values = (g.iterated_values || []).join('; ')
  const { start, end, metaIndent } = scenarioMetadataLineRange(lines, block)
  for (let i = start; i < end; i += 1) {
    const m = lines[i].match(ITERATES_LINE_RE)
    if (m && lines[i].includes(`${g.iterated_dimension} =`)) {
      return [...lines.slice(0, i), `${m[1]}${m[2]} Iterates: ${g.iterated_dimension} = ${values}`, ...lines.slice(i + 1)]
    }
  }
  const insertLine = `${' '.repeat(metaIndent)}- Iterates: ${g.iterated_dimension} = ${values}`
  return [...lines.slice(0, block.start + 1), insertLine, ...lines.slice(block.start + 1)]
}

// Pure (item 003 fix round 1, finding 5; position constraint per finding 10): rewrite (or
// insert) the survivor's `Applies to:` line to g.new_applies_to, verbatim, joined with the same
// `; ` separator the grammar uses elsewhere. Mirrors rewriteSurvivorIterates's
// find-existing-in-metadata-range-else-insert-after-title shape.
function rewriteSurvivorAppliesTo(lines, g) {
  const block = findScenarioBlock(lines, g.survivor_title)
  if (!block) throw new Error(`HALT_PHASE4C_SURVIVOR_NOT_FOUND: survivor_title "${g.survivor_title}" (group ${g.group_id}) matched no candidate scenario block`)
  const values = g.new_applies_to.join('; ')
  const { start, end, metaIndent } = scenarioMetadataLineRange(lines, block)
  for (let i = start; i < end; i += 1) {
    const m = lines[i].match(APPLIES_TO_LINE_RE)
    if (m) {
      return [...lines.slice(0, i), `${m[1]}${m[2]} Applies to: ${values}`, ...lines.slice(i + 1)]
    }
  }
  const insertLine = `${' '.repeat(metaIndent)}- Applies to: ${values}`
  return [...lines.slice(0, block.start + 1), insertLine, ...lines.slice(block.start + 1)]
}

// Pure: post-compress budget diagnostic telemetry (criterion 13). computePriorityBudget feeds
// NO prompt in the exhaustive path — the budget is recorded here as calibration data (§8.1).
export function buildPriorityBudgetDiagnostic({ candidateDraft, compressedDraft, budget, formula, now }) {
  const candidate_count = countScenarioTags(candidateDraft)
  const compressed_count = countScenarioTags(compressedDraft)
  return {
    candidate_count,
    compressed_count,
    band: classifyBudgetBand(compressed_count, budget),
    budget,
    formula,
    computed_at: (now || new Date()).toISOString(),
  }
}
