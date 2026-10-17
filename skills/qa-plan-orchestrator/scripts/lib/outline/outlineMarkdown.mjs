// Pure: the plan outline (ADR 0037, issue #962) as Markdown — the file the
// operator reads and edits. Code builds the fixed skeleton (every canonical
// layer, plus the UI checklist sections when the plan has UI); the outline
// agent's proposal only fills subcategories, intents, shared setups and
// evidence assignments.
//
// Shape (the layer tree comes first so the shared plan-tree check reads it):
//   - <Layer>
//       - <Subcategory title>
//           - Intent: <one line>
//           - Evidence: <id>, <id>       (simple IDs) or ["<id>", "<id>"]
//           - Setup: <setup id>, ...
//           - Confidence: low            (only when the agent is unsure)
//       - Not applicable: <reason>       (an empty layer)
//   ## Shared setups
//   - <id>: object=<...>; role=<...>; starting state=<...>
//   ## Evidence items
//   - <id> [<kind>]: <text>              (complex IDs are JSON strings)
import { CANONICAL_TOP_LAYERS, UI_CHECKLIST_SECTIONS } from '../layeringContracts/canonicalLayeringConstants.mjs'

const list = (value) => (Array.isArray(value) ? value : [])
const oneLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()
const isSimpleId = (id) => /^[\w:.-]+$/.test(id)
const encodeId = (id) => isSimpleId(id) ? id : JSON.stringify(id)
const encodeEvidence = (ids) => ids.every(isSimpleId) ? ids.join(', ') : JSON.stringify(ids)

export function outlineLayers({ hasUi = false, optionalLayers = [] } = {}) {
  return [...CANONICAL_TOP_LAYERS, ...(hasUi ? UI_CHECKLIST_SECTIONS : [])]
    .filter((layer) => !optionalLayers.includes(layer))
}

function subcategoryLines(sub) {
  return [
    `    - ${oneLine(sub.title)}`,
    `        - Intent: ${oneLine(sub.intent)}`,
    ...(list(sub.evidence).length ? [`        - Evidence: ${encodeEvidence(list(sub.evidence))}`] : []),
    ...(list(sub.setups).length ? [`        - Setup: ${list(sub.setups).join(', ')}`] : []),
    ...(String(sub.confidence ?? '').toLowerCase() === 'low' ? ['        - Confidence: low'] : []),
  ]
}

function layerLines(layer, subs, reason) {
  if (subs.length) return [`- ${layer}`, ...subs.flatMap(subcategoryLines)]
  return [`- ${layer}`, ...(reason ? [`    - Not applicable: ${oneLine(reason)}`] : [])]
}

/** Build the outline Markdown from the fixed skeleton + the agent's proposal. */
export function buildOutlineMarkdown({ featureId, hasUi = false, optionalLayers = [], evidence = [], proposal = {} }) {
  const skeleton = outlineLayers({ hasUi, optionalLayers })
  const subs = list(proposal.subcategories)
  const reasons = proposal.empty_layer_reasons ?? {}
  // A proposal under a non-canonical layer is kept (appended) so the gate names it.
  const extra = [...new Set(subs.map((s) => s.layer).filter((l) => !skeleton.includes(l)))]
  const tree = [...skeleton, ...extra].flatMap((layer) => layerLines(layer, subs.filter((s) => s.layer === layer), reasons[layer]))
  const setups = list(proposal.shared_setups).map((s) => `- ${s.id}: object=${oneLine(s.object)}; role=${oneLine(s.role)}; starting state=${oneLine(s.starting_state)}`)
  const items = evidence.map((item) => `- ${encodeId(item.id)} [${item.kind}]: ${oneLine(item.text)}`)
  return [
    `# Plan outline — ${featureId}`,
    '',
    'Edit this file to fix any problem the outline gate names, then run `--resume`.',
    'It is re-checked, not regenerated. Every evidence item must sit under exactly one subcategory.',
    '',
    ...tree,
    '',
    '## Shared setups',
    '',
    ...(setups.length ? setups : ['- none']),
    '',
    '## Evidence items',
    '',
    ...(items.length ? items : ['- none']),
    '',
  ].join('\n')
}

const DETAIL_RE = /^ {8}[-*]\s+(Intent|Evidence|Setup|Confidence):\s*(.*)$/i
const SUB_RE = /^ {4}[-*]\s+(.*)$/
const LAYER_RE = /^[-*]\s+(.*)$/

/** Parse the subcategory details of an outline: [{ layer, title, evidence, setups, confidence }]. */
export function parseOutlineSubcategories(markdown) {
  const lines = String(markdown ?? '').split('\n')
  const end = lines.findIndex((line, index) => index > 0 && /^##\s/.test(line))
  const subs = []
  let layer = null
  for (const line of end < 0 ? lines : lines.slice(0, end)) {
    if (LAYER_RE.test(line)) { layer = LAYER_RE.exec(line)[1].trim(); continue }
    const detail = DETAIL_RE.exec(line)
    if (detail && subs.length) { applyDetail(subs.at(-1), detail[1].toLowerCase(), detail[2]); continue }
    const sub = SUB_RE.exec(line)
    if (sub && layer && !/^(?:not applicable|n\/a|reason)\s*[:\u2014-]/i.test(sub[1].trim())) {
      subs.push({ layer, title: sub[1].trim(), evidence: [], setups: [], confidence: null })
    }
  }
  return subs
}

/** Pure: canonical evidence id — operator checks (OP-) are case-insensitive. */
const normalizeSerializedId = (id) => id.replace(/^(\s*op-)(.*)$/is, (_, prefix, rest) => prefix.toUpperCase() + rest.toUpperCase())
export const normalizeEvidenceId = (id) => normalizeSerializedId(String(id ?? '').trim())

const splitIds = (text) => text.split(',').map(normalizeEvidenceId).filter(Boolean)

function parseEvidenceIds(text) {
  if (!text.trimStart().startsWith('[')) return splitIds(text)
  const ids = JSON.parse(text)
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
    throw new Error('Outline Evidence must be a JSON array of string IDs.')
  }
  return ids.map(normalizeSerializedId).filter(Boolean)
}

function applyDetail(sub, key, value) {
  if (key === 'evidence') sub.evidence.push(...parseEvidenceIds(value))
  else if (key === 'setup') sub.setups.push(...splitIds(value))
  else if (key === 'confidence') sub.confidence = value.trim().toLowerCase()
  else if (key === 'intent') sub.intent = value.trim()
}

function parseEvidenceItem(line) {
  const match = /^[-*]\s+("(?:[^"\\]|\\.)*"|\S+?)\s+\[([^\]]+)\]:/.exec(line)
  if (!match) {
    if (/^[-*]\s+"/.test(line)) throw new Error('Malformed JSON evidence catalog row.')
    return null
  }
  const id = match[1].startsWith('"') ? normalizeSerializedId(JSON.parse(match[1])) : normalizeEvidenceId(match[1])
  return { id, kind: match[2].trim() }
}

/** Parse the "## Evidence items" section: [{ id, kind }]. */
export function parseOutlineEvidenceItems(markdown) {
  const text = String(markdown ?? '')
  const start = text.search(/^## Evidence items\s*$/m)
  if (start < 0) return []
  const section = text.slice(start).split('\n').slice(1)
  const stop = section.findIndex((line) => /^#{1,6}\s/.test(line))
  return (stop < 0 ? section : section.slice(0, stop))
    .map(parseEvidenceItem)
    .filter(Boolean)
}
