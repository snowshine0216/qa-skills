// Shared plan-tree check (ADR 0037, issue #957). Pure: Markdown in, problems
// out. Reads the layer -> subcategory tree of a plan (or plan outline) and
// reports every structural problem:
//   - only canonical layers, each exactly once, in canonical order;
//   - when the plan has UI, the checklist sections Platform, Upgrade,
//     UI Responsive, Pendo follow the canonical layers, in that order;
//   - a required (canonical) layer with no subcategory must carry a written
//     reason (a child bullet "Not applicable: <reason>");
//   - optionally, the tree must equal an approved outline tree.
// There is no escape hatch: a `top_layer_exception` comment changes nothing.

import { normalizeContent, stripHtmlComments } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs'
import { CANONICAL_TOP_LAYERS, UI_CHECKLIST_SECTIONS } from './canonicalLayeringConstants.mjs'

const BULLET_RE = /^( *)[-*]\s+(.*)$/
const EMPTY_REASON_RE = /^(?:not applicable|n\/a|reason)\s*[:\u2014-]\s*\S/i

/** True when a nestedBlocks() block is an empty layer carrying a written reason. */
export function isEmptyLayerWithReason(blockLines) {
  const children = blockLines.filter((line) => /^ {4}[-*]\s+/.test(line))
  return children.length > 0
    && children.every((line) => EMPTY_REASON_RE.test(line.replace(/^ {4}[-*]\s+/, '').trim()))
    && !blockLines.some((line) => /<P\d+>/i.test(line))
}

const newLayer = (title) => ({ layer: title, subcategories: [], emptyReason: null })

function treeRegionLines(content) {
  const lines = stripHtmlComments(normalizeContent(content)).split('\n')
  const start = lines.findIndex((line) => /^[-*]\s+\S/.test(line))
  if (start < 0) return []
  const rest = lines.slice(start)
  const end = rest.findIndex((line) => /^#{1,6}\s/.test(line))
  return end < 0 ? rest : rest.slice(0, end)
}

function applyLine(tree, line) {
  const match = BULLET_RE.exec(line)
  if (!match) return tree
  const indent = match[1].length
  const text = match[2].trim()
  if (indent === 0) return [...tree, newLayer(text)]
  const current = tree.at(-1)
  if (!current || indent !== 4) return tree
  const updated = EMPTY_REASON_RE.test(text)
    ? { ...current, emptyReason: text }
    : { ...current, subcategories: [...current.subcategories, text] }
  return [...tree.slice(0, -1), updated]
}

/** Parse a plan or outline into [{ layer, subcategories: string[], emptyReason }]. */
export function parsePlanTree(content) {
  return treeRegionLines(content).reduce(applyLine, [])
}

const problem = (code, layer, message, extra = {}) => ({ code, layer, ...extra, message })

function membershipProblems(layers, allowed) {
  const seen = new Set()
  const problems = []
  for (const layer of layers) {
    if (!allowed.includes(layer)) problems.push(problem('unknown_layer', layer, `Top layer "${layer}" is not an allowed layer.`))
    else if (seen.has(layer)) problems.push(problem('duplicate_layer', layer, `Top layer "${layer}" appears more than once.`))
    seen.add(layer)
  }
  return problems
}

export const PLATFORM_FIX = ' Fix: add a top-level "- Platform" layer (when the feature has no platform surface, put "    - Not applicable: <reason>" under it), or set "has_ui": false in task.json for a feature with no UI, then re-run.'

function missingProblems(layers, required) {
  return required
    .filter((layer) => !layers.includes(layer))
    .map((layer) => problem('missing_layer', layer, `Required top layer "${layer}" is missing.${layer === 'Platform' ? PLATFORM_FIX : ''}`))
}

function orderProblems(layers, allowed) {
  const firsts = [...new Set(layers.filter((layer) => allowed.includes(layer)))]
  const problems = []
  firsts.reduce((maxRank, layer) => {
    const rank = allowed.indexOf(layer)
    if (rank < maxRank) problems.push(problem('out_of_order_layer', layer, `Top layer "${layer}" is out of canonical order.`))
    return Math.max(rank, maxRank)
  }, -1)
  return problems
}

function emptyProblems(tree) {
  return tree
    .filter((node) => CANONICAL_TOP_LAYERS.includes(node.layer))
    .filter((node) => node.subcategories.length === 0 && !node.emptyReason)
    .map((node) => problem('empty_layer_without_reason', node.layer, `Required top layer "${node.layer}" is empty and has no written reason.`))
}

/** Compare two trees; returns outline-mismatch problems (same layers, same subcategories, same order). */
export function compareTreeToOutline(tree, outlineTree) {
  const problems = []
  const actualLayers = tree.map((node) => node.layer)
  const outlineLayers = outlineTree.map((node) => node.layer)
  for (const layer of actualLayers.filter((l) => !outlineLayers.includes(l))) {
    problems.push(problem('outline_extra_layer', layer, `Top layer "${layer}" is not in the approved outline.`))
  }
  for (const layer of outlineLayers.filter((l) => !actualLayers.includes(l))) {
    problems.push(problem('outline_missing_layer', layer, `Approved outline layer "${layer}" is missing from the plan.`))
  }
  if (problems.length === 0 && actualLayers.join('\n') !== outlineLayers.join('\n')) {
    problems.push(problem('outline_layer_order', null, 'Top layers are not in the approved outline order.'))
  }
  for (const node of outlineTree) {
    const actual = tree.find((candidate) => candidate.layer === node.layer)
    if (!actual) continue
    for (const sub of actual.subcategories.filter((s) => !node.subcategories.includes(s))) {
      problems.push(problem('outline_extra_subcategory', node.layer, `Subcategory "${sub}" under "${node.layer}" is not in the approved outline.`, { subcategory: sub }))
    }
    for (const sub of node.subcategories.filter((s) => !actual.subcategories.includes(s))) {
      problems.push(problem('outline_missing_subcategory', node.layer, `Approved subcategory "${sub}" under "${node.layer}" is missing.`, { subcategory: sub }))
    }
    const sameSet = actual.subcategories.length === node.subcategories.length
      && actual.subcategories.every((s) => node.subcategories.includes(s))
    if (sameSet && actual.subcategories.join('\n') !== node.subcategories.join('\n')) {
      problems.push(problem('outline_subcategory_order', node.layer, `Subcategories under "${node.layer}" are not in the approved outline order.`))
    }
  }
  return problems
}

/**
 * Check a plan's (or outline's) layer tree.
 * @param {string} content Markdown plan or outline.
 * @param {{ hasUi?: boolean, outline?: string|Array, optionalLayers?: string[] }} [options]
 *   requirePlatform: when true, Platform is required (an empty Platform with a
 *   written 'Not applicable: <reason>' passes) — the BCIN-152 defect.
 *   hasUi: when true, Platform/Upgrade/UI Responsive/Pendo are required after the
 *   canonical layers; when false they are optional but still ordered.
 *   optionalLayers: layers allowed to be absent (non_user_facing skip list).
 *   outline: approved outline (Markdown or parsed tree) the tree must equal.
 * @returns {{ ok: boolean, problems: Array<{code, layer, message}>, tree }}
 */
export function checkPlanTree(content, options = {}) {
  const { hasUi = false, requirePlatform = false, outline = null, optionalLayers = [] } = options
  const tree = parsePlanTree(content)
  const layers = tree.map((node) => node.layer)
  const allowed = [...CANONICAL_TOP_LAYERS, ...UI_CHECKLIST_SECTIONS]
  const base = hasUi ? allowed : [...CANONICAL_TOP_LAYERS, ...(requirePlatform ? ['Platform'] : [])]
  const required = base.filter((layer) => !optionalLayers.includes(layer))
  const outlineTree = typeof outline === 'string' ? parsePlanTree(outline) : outline
  const problems = [
    ...membershipProblems(layers, allowed),
    ...missingProblems(layers, required),
    ...orderProblems(layers, allowed),
    ...emptyProblems(tree),
    ...(outlineTree ? compareTreeToOutline(tree, outlineTree) : []),
  ]
  return { ok: problems.length === 0, problems, tree }
}

/** Distinct exit code for a refused plan tree (5/10/11/12/13 are taken). */
export const PLAN_TREE_INVALID_EXIT = 14

/** Throwing form for publish gates. */
export function assertPlanTree(content, options = {}) {
  const result = checkPlanTree(content, options)
  if (result.ok) return result
  const error = new Error(`PLAN_TREE_INVALID\n${result.problems.map((p) => p.message).join('\n')}`)
  error.code = PLAN_TREE_INVALID_EXIT
  throw error
}

/**
 * Pure: the publish-gate tree options for a run (phase 6, phase 7, --refine).
 * Platform is required for a user-facing feature unless the task says it has
 * no UI; a plan with no platform surface writes "Not applicable: <reason>".
 */
export function publishTreeOptions(task = {}, skipLayers = []) {
  const userFacing = String(task.feature_classification || '').trim().toLowerCase() !== 'non_user_facing'
  return { optionalLayers: skipLayers, requirePlatform: userFacing && task.has_ui !== false }
}
