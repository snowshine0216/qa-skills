// Pure: parallel drafting of large layers (ADR 0037, issue #965).
// When Core Functional Flows or X-Func has MORE than 10 subcategories in the
// approved outline, each of that layer's subcategories is one
// qa-outline-section-drafter request; no other layer is ever split. Code
// stitches the parts into their outline slots; the orchestrator draft writes
// only cross-subcategory content.
import { parseOutlineSubcategories } from './outlineMarkdown.mjs'

export const SPLIT_LAYERS = Object.freeze(['Core Functional Flows', 'X-Func'])
export const SPLIT_THRESHOLD = 10
export const SECTION_DRAFTER = 'qa-outline-section-drafter'

const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'part'

/** The parts to draft in parallel, in outline order. */
export function planOutlineFanOut(outlineMarkdown) {
  const subs = parseOutlineSubcategories(outlineMarkdown)
  return SPLIT_LAYERS.flatMap((layer) => {
    const layerSubs = subs.filter((sub) => sub.layer === layer)
    if (layerSubs.length <= SPLIT_THRESHOLD) return []
    return layerSubs.map((sub, index) => ({
      ...sub,
      index: index + 1,
      partId: `${slug(layer)}/${String(index + 1).padStart(2, '0')}-${slug(sub.title)}`,
    }))
  })
}

export const splitLayersOf = (parts) => [...new Set(parts.map((part) => part.layer))]

/** Problems with one part's output ([] when it is a valid scenarios-only part). */
export function partProblems(content) {
  const lines = String(content ?? '').split('\n').filter((line) => line.trim())
  const problems = []
  if (!lines.some((line) => /^ {8}[-*]\s+<P\d>/.test(line))) problems.push('no_scenarios')
  if (lines.some((line) => /^(?: {0,7})[-*]\s+/.test(line) || /^#{1,6}\s/.test(line))) problems.push('content_outside_subcategory')
  return problems
}

const scenarioTitles = (content) => String(content ?? '').split('\n')
  .map((line) => /^ {8}[-*]\s+<P\d>\s+(.*)$/.exec(line)?.[1]?.trim())
  .filter(Boolean)

/** Titles that appear in more than one part (code-flagged duplicates). */
export function duplicateTitles(partsWithContent) {
  const owners = new Map()
  for (const part of partsWithContent) for (const title of scenarioTitles(part.content)) {
    owners.set(title, [...(owners.get(title) ?? []), part])
  }
  return [...owners].filter(([, list]) => list.length > 1).map(([title, list]) => ({ title, parts: list.map((p) => p.title) }))
}

const FIX_SECTION_RE = /^## Duplicate title fixes\s*$/m
const FIX_LINE_RE = /^-\s+(.+?)\s+\|\s+(.+?)\s+=>\s+(.+)$/

/** Parse + strip the orchestrator's "## Duplicate title fixes" section. */
export function extractTitleFixes(content) {
  const text = String(content ?? '')
  const start = text.search(FIX_SECTION_RE)
  if (start < 0) return { content: text, fixes: [] }
  const rest = text.slice(start).split('\n')
  const stop = rest.findIndex((line, i) => i > 0 && /^#{1,6}\s/.test(line))
  const section = stop < 0 ? rest : rest.slice(0, stop)
  const fixes = section.map((line) => FIX_LINE_RE.exec(line)).filter(Boolean).map((m) => ({ subcategory: m[1], from: m[2], to: m[3] }))
  const remaining = stop < 0 ? '' : rest.slice(stop).join('\n')
  return { content: `${text.slice(0, start).replace(/\n+$/, '\n')}${remaining}`, fixes }
}

function applyFixes(part, fixes, flagged) {
  let content = part.content
  for (const fix of fixes.filter((f) => f.subcategory === part.title)) {
    content = content.replace(new RegExp(`^( {8}[-*]\\s+<P\\d>\\s+)${escape(fix.from)}\\s*$`, 'm'), `$1${fix.to}`)
  }
  // Any flagged duplicate the orchestrator did not fix is renamed deterministically.
  for (const dup of flagged.filter((d) => d.parts.slice(1).includes(part.title))) {
    content = content.replace(new RegExp(`^( {8}[-*]\\s+<P\\d>\\s+)${escape(dup.title)}\\s*$`, 'm'), `$1${dup.title} (${part.title})`)
  }
  return content
}
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Stitch parts into their outline slots, replacing anything drafted there. */
export function stitchOutlineParts(draft, partsWithContent) {
  const { content, fixes } = extractTitleFixes(draft)
  const flagged = duplicateTitles(partsWithContent)
  const lines = content.split('\n')
  const out = []
  let layer = null
  let skipping = false
  for (const line of lines) {
    if (/^#{1,6}\s/.test(line)) { layer = null; skipping = false; out.push(line); continue }
    if (/^[-*]\s+/.test(line)) { layer = line.replace(/^[-*]\s+/, '').trim(); skipping = false; out.push(line); continue }
    const sub = /^ {4}[-*]\s+(.*)$/.exec(line)
    if (sub) {
      const part = partsWithContent.find((p) => p.layer === layer && p.title === sub[1].trim())
      out.push(line)
      skipping = Boolean(part)
      if (part) out.push(...applyFixes(part, fixes, flagged).replace(/\n+$/, '').split('\n'))
      continue
    }
    if (skipping && (/^ {8,}\S/.test(line) || line.trim() === '')) { if (line.trim() === '') out.push(line); continue }
    skipping = false
    out.push(line)
  }
  return out.join('\n')
}
