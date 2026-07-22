// The capability-matrix article boundary (plan Item 3.5): parse, subtract
// unconfirmed values, diagnose, and render the ONLY view a resolver prompt sees.
//
// Two defects shape this module:
//
// 1. Gap 3 — `## Unconfirmed` was never read on the consumption side. A value
//    could sit in the trusted machine block AND be declared unconfirmed
//    (grid-metric-position:middle did), and it flowed into the spine as
//    confirmed, producing unsupported coverage. Subtraction happens HERE, before
//    anything downstream can enumerate it.
//
// 2. The old readCapabilityMatrixStanzas degraded every failure to `[]`, so an
//    unreadable/malformed REQUIRED article was indistinguishable from one with
//    no stanzas. Every failure now carries a typed diagnosis and the caller
//    decides (fresh hard-fails; refine retains the prior spine).
//
// Pure helpers first, thin I/O edges last.
import { readFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'

const fail = (code, detail) => { throw new Error(`${code}: ${detail}`) }

// Pure: comparison key for a stanza value — case/whitespace-insensitive, so
// "  html " and "HTML" are the same value. DISPLAY values are never rewritten.
const normalize = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

// Pure: the bounded `## Unconfirmed` section, as {dimensionId, value} rows.
// Bounded matters: `## Sources` rows are citations, not unconfirmed
// declarations, so parsing must stop at the next "## " heading.
export function parseUnconfirmedIds(articleText) {
  const section = (String(articleText ?? '').split('\n## Unconfirmed')[1] || '').split('\n## ')[0]
  const rows = [...section.matchAll(/^-\s*id:\s*(.+)$/gm)].map((m) => m[1].trim())
  const seen = new Set()
  return rows.map((raw) => {
    const idx = raw.indexOf(':') // FIRST colon only — a value may itself contain one
    if (idx <= 0 || idx === raw.length - 1) {
      fail('CAPABILITY_UNCONFIRMED_MALFORMED_ID', `"${raw}" is not a <stanza-id>:<value> row`)
    }
    if (seen.has(raw)) fail('CAPABILITY_UNCONFIRMED_DUPLICATE_ID', `"${raw}" is declared twice`)
    seen.add(raw)
    return { dimensionId: raw.slice(0, idx).trim(), value: raw.slice(idx + 1).trim() }
  })
}

// Pure: remove every unconfirmed value from its stanza, immutably, reporting
// each removal. An overlap is a defect in the article, so it is surfaced as a
// diagnostic rather than silently healed.
export function subtractUnconfirmedValues(stanzas, unconfirmedIds) {
  const byDimension = new Map()
  for (const { dimensionId, value } of unconfirmedIds || []) {
    if (!byDimension.has(dimensionId)) byDimension.set(dimensionId, new Set())
    byDimension.get(dimensionId).add(normalize(value))
  }
  const diagnostics = []
  const out = (Array.isArray(stanzas) ? stanzas : []).map((stanza) => {
    const drop = byDimension.get(stanza.id)
    if (!drop) return stanza
    const values = stanza.values.filter((v) => {
      if (!drop.has(normalize(v))) return true
      diagnostics.push({ code: 'CAPABILITY_UNCONFIRMED_OVERLAP', dimensionId: stanza.id, value: v })
      return false
    })
    if (values.length === stanza.values.length) return stanza
    if (values.length === 0) {
      diagnostics.push({ code: 'CAPABILITY_STANZA_EMPTY_AFTER_SUBTRACTION', dimensionId: stanza.id })
    }
    return { ...stanza, values }
  })
  return { stanzas: out, diagnostics }
}

// Pure: one stanza block -> {id, values, axes, source}. Field-level problems are
// returned as diagnostics by the caller, never swallowed.
function parseStanza(block) {
  const field = (name) => {
    const m = block.match(new RegExp(`^${name}:\\s*(.+)$`, 'm'))
    return m ? m[1].trim() : null
  }
  const id = field('id')
  if (!id) return null
  const splitPipe = (raw) => String(raw || '').split('|').map((t) => t.trim()).filter(Boolean)
  const axesRaw = field('axes')
  return {
    id,
    values: splitPipe(field('values')),
    axes: !axesRaw || axesRaw === '-' ? [] : splitPipe(axesRaw),
    source: field('source'),
  }
}

// Pure: the `## Capability matrix` fenced stanza block. Returns typed
// diagnostics instead of collapsing to [] — a missing/duplicated fence or a
// valueless stanza is a real defect, not "no stanzas".
export function parseCapabilityMatrixStanzas(articleText) {
  const section = String(articleText ?? '').split('## Capability matrix')[1]
  if (section === undefined) {
    return { stanzas: [], diagnostics: [{ code: 'CAPABILITY_ARTICLE_NO_MATRIX_SECTION' }] }
  }
  const fences = [...section.matchAll(/```([\s\S]*?)```/g)]
  if (fences.length === 0) return { stanzas: [], diagnostics: [{ code: 'CAPABILITY_ARTICLE_NO_MACHINE_FENCE' }] }
  if (fences.length > 1) {
    return { stanzas: [], diagnostics: [{ code: 'CAPABILITY_ARTICLE_MULTIPLE_MACHINE_FENCES', count: fences.length }] }
  }
  const stanzas = fences[0][1].split(/\n\s*\n/).map(parseStanza).filter(Boolean)
  const diagnostics = []
  const seen = new Set()
  for (const s of stanzas) {
    if (seen.has(s.id)) diagnostics.push({ code: 'CAPABILITY_ARTICLE_DUPLICATE_STANZA_ID', dimensionId: s.id })
    seen.add(s.id)
    if (s.values.length === 0) diagnostics.push({ code: 'CAPABILITY_ARTICLE_STANZA_NO_VALUES', dimensionId: s.id })
  }
  return { stanzas, diagnostics }
}

// Pure: frontmatter review status. An absent status is a DRAFT — file existence
// never promotes an article to trusted, and a draft that predates this
// remediation is still a draft (ADR 0025 §5).
export function parseReviewStatus(articleText) {
  const fm = String(articleText ?? '').split('---')[1] || ''
  return /^\s*status:\s*reviewed\s*$/m.test(fm) ? 'reviewed' : 'draft'
}

const malformed = (diagnostics, reviewStatus, contentHash) =>
  ({ readStatus: 'malformed', reviewStatus, stanzas: [], unconfirmed: [], diagnostics, contentHash })

// I/O edge: the typed replacement for readCapabilityMatrixStanzas. Distinguishes
// absent / unreadable / malformed / ok, and returns POST-SUBTRACTION stanzas so
// no consumer can enumerate an unconfirmed value.
export async function readCapabilityMatrixArticle(path) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    const readStatus = err && err.code === 'ENOENT' ? 'absent' : 'unreadable'
    return {
      readStatus, reviewStatus: null, stanzas: [], unconfirmed: [], contentHash: null,
      diagnostics: [{ code: `CAPABILITY_ARTICLE_${readStatus.toUpperCase()}`, path, message: err.message }],
    }
  }
  const contentHash = createHash('sha256').update(raw).digest('hex')
  const reviewStatus = parseReviewStatus(raw)

  let unconfirmed
  try {
    unconfirmed = parseUnconfirmedIds(raw)
  } catch (err) {
    return malformed([{ code: 'CAPABILITY_ARTICLE_UNCONFIRMED_MALFORMED', message: err.message }], reviewStatus, contentHash)
  }

  const parsed = parseCapabilityMatrixStanzas(raw)
  if (parsed.diagnostics.length > 0) return malformed(parsed.diagnostics, reviewStatus, contentHash)

  const subtracted = subtractUnconfirmedValues(parsed.stanzas, unconfirmed)
  return {
    readStatus: 'ok',
    reviewStatus,
    stanzas: subtracted.stanzas,
    unconfirmed,
    diagnostics: subtracted.diagnostics,
    contentHash,
  }
}

// Pure: render the projection body — validated post-subtraction stanzas plus
// their source citations, and nothing else.
export function renderCapabilityProjection({ stanzas, sourceArticle }) {
  const blocks = stanzas.map((s) => [
    `id: ${s.id}`,
    `values: ${s.values.join(' | ')}`,
    `axes: ${s.axes && s.axes.length ? s.axes.join('|') : '-'}`,
    ...(s.source ? [`source: ${s.source}`] : []),
  ].join('\n'))
  return [
    '# Capability matrix (orchestrator-rendered projection)',
    '',
    `Source article: ${sourceArticle}`,
    'Scoped-trusted for dimension/value ENUMERATION only. Values declared unconfirmed in the',
    'source article have already been removed — this projection is the complete confirmed set.',
    '',
    '```',
    blocks.join('\n\n'),
    '```',
    '',
  ].join('\n')
}

// I/O edge: the ONLY article view passed to a resolver prompt. Prompts read this
// projection, never the raw article, so the subtraction cannot be bypassed by an
// agent reading the file itself.
export async function writeCapabilityProjection({ stanzas, sourceArticle, outputPath }) {
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFileAtomic(outputPath, renderCapabilityProjection({ stanzas, sourceArticle }))
  return outputPath
}
