// Pure helpers for capabilityDraftPersist.mjs (plan Item 5.1/5.2; ADR 0025 §5).
// Frontmatter/table parsing is intentionally line-based, not a general YAML/
// Markdown-table parser — it only has to round-trip the shape this repo's own
// capability-matrix articles use (see knowledge/domain/capability-matrix-advanced-sort.md),
// the same convention skills/qa-plan-orchestrator/scripts/lib/capabilityArticle.mjs
// already reads on the consumption side.
import { resolve, sep } from 'node:path'

// Step 3 (plan 2026-07-18): `confluence-summary` — the ONE curated grounding
// doc the runner writes from a summarizer's condensation of the selected
// multi-hit candidate bodies — grounds a claim. Raw `confluence-candidate`
// exports are AUDIT-only (deliberately absent here), so a candidate body can
// never ground a claim; only the curated summary can.
export const GROUNDING_TOOLS = new Set(['confluence-export', 'confluence-summary', 'http-fetch'])
const RECEIPT_TOKEN_RE = /^receipt:([^#\s]+)#(\S+)$/
const STOPWORDS = new Set([
  'a', 'an', 'the', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'is', 'are', 'with', 'by', 'as', 'at', 'be',
])

// Pure: the same comparison-key normalization capabilityArticle.mjs uses for
// stanza values — case/whitespace-insensitive. Kept identical on purpose so a
// value confirmed in the machine block and a value cited in an evidence row
// are compared the same way everywhere in this lane.
export function normalizeValue(v) {
  return String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Pure: newline + Unicode normalization shared by the artifact bytes and the
// assertion_span before the verbatim-occurrence check — CRLF vs LF and
// composed-vs-decomposed Unicode must never cause a real quote to read as
// "not found".
export function normalizeForSpanMatch(text) {
  return String(text ?? '').normalize('NFC').replace(/\r\n?/g, '\n')
}

// Pure: '---\nfrontmatter\n---\nbody' -> {frontmatter, body}, or null if the
// text does not open with a frontmatter fence at position 0 (mirrors
// capabilityArticle.mjs's parseReviewStatus's `split('---')[1]` convention,
// but validates the leading fence exists rather than defaulting to '').
export function splitFrontmatter(text) {
  const raw = String(text ?? '')
  const parts = raw.split('---')
  if (parts.length < 3 || parts[0] !== '') return null
  return { frontmatter: parts[1], body: parts.slice(2).join('---') }
}

// Pure: force `status: draft` into a frontmatter block regardless of what it
// claimed — an input claiming `status: reviewed` round-trips as exactly
// `status: draft` (ADR 0025 §5 — operator promotion, never machine
// self-promotion, is the trust gate).
export function forceDraftStatus(frontmatter) {
  const lines = String(frontmatter ?? '').split('\n')
  let replaced = false
  const next = lines.map((line) => {
    if (/^\s*status\s*:/.test(line)) {
      replaced = true
      return 'status: draft'
    }
    return line
  })
  if (!replaced) {
    // Insert before the first trailing blank line (the conventional gap
    // before the closing `---` fence) so the block stays well-formed; if
    // there is no trailing blank line, append.
    const lastIdx = next.length - 1
    if (lastIdx >= 0 && next[lastIdx].trim() === '') {
      next.splice(lastIdx, 0, 'status: draft')
    } else {
      next.push('status: draft')
    }
  }
  return next.join('\n')
}

// Pure: `tags: [capability-matrix, ...]` (inline array, the convention this
// repo's capability articles use) or a YAML list item form.
export function frontmatterHasCapabilityMatrixTag(frontmatter) {
  const fm = String(frontmatter ?? '')
  const inline = fm.match(/tags:\s*\[([^\]]*)\]/)
  if (inline) return inline[1].split(',').map((s) => s.trim()).includes('capability-matrix')
  return /^\s*-\s*capability-matrix\s*$/m.test(fm)
}

// Pure: the slug embedded in `source: legacy-capability-research/<slug>`, or
// null if the line is absent/malformed. Structural only — validating that the
// slug matches a CALLER-expected value is persistCapabilityDraft's job (it
// receives an explicit `slug` param); this just checks the draft's own
// internal shape.
export function frontmatterSourceSlug(frontmatter) {
  const m = String(frontmatter ?? '').match(/^source:\s*legacy-capability-research\/(\S+)\s*$/m)
  return m ? m[1].trim() : null
}

// Pure: the raw text of the SINGLE fenced block under `## Capability matrix`,
// or null if the section/fence is absent or duplicated — used only for the
// "no `;` in the fenced block" check; stanza parsing itself is delegated to
// capabilityArticle.mjs's parseCapabilityMatrixStanzas (never reimplemented).
export function extractCapabilityMatrixFence(articleText) {
  const section = String(articleText ?? '').split('## Capability matrix')[1]
  if (section === undefined) return null
  const fences = [...section.matchAll(/```([\s\S]*?)```/g)]
  if (fences.length !== 1) return null
  return fences[0][1]
}

function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c))
}

// Pure: the bounded `## Evidence bindings` markdown table -> rows. Bounded the
// same way parseUnconfirmedIds is bounded in capabilityArticle.mjs: stop at
// the next `## ` heading so later sections are never misread as table rows.
// A cell may not itself contain a literal `|` (known limitation — assertion
// spans in practice are prose, not pipe-delimited data).
export function parseEvidenceBindingsTable(articleText) {
  const section = (String(articleText ?? '').split('\n## Evidence bindings')[1] || '').split('\n## ')[0]
  const rows = []
  for (const rawLine of section.split('\n')) {
    const line = rawLine.trim()
    if (!line.startsWith('|')) continue
    const cells = line.split('|').slice(1, -1).map((c) => c.trim())
    if (cells.length < 4) continue
    if (isSeparatorRow(cells)) continue
    if (cells[0].toLowerCase() === 'stanza_id') continue // header row
    rows.push({ stanza_id: cells[0], value: cells[1], receipt_token: cells[2], assertion_span: cells[3] })
  }
  return rows
}

// Pure: `receipt:<attempt_id>#<artifact_id>` — the ONLY typed source grammar
// that can ground a stanza or an evidence-binding row. Free text / bare URLs
// never match this and are rejected by construction, not by a denylist.
export function parseReceiptToken(token) {
  const m = typeof token === 'string' ? token.match(RECEIPT_TOKEN_RE) : null
  return m ? { attemptId: m[1], artifactId: m[2] } : null
}

// Pure: non-stopword tokens derived from a stanza id (e.g.
// "grid-metric-position" -> ["grid","metric","position"]) — the "unrelated
// concept" guard requires at least one of these to appear in a bound span.
export function stanzaTokens(stanzaId) {
  return String(stanzaId ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
}

// Pure: is `childAbs` equal to or inside `parentAbs`, after resolving both.
// Used for every "must be contained in this directory" check in this lane
// (article-under-knowledgeDir/domain, artifact-under-fetchRoot).
export function isPathInside(parentAbs, childAbs) {
  const parent = resolve(parentAbs)
  const child = resolve(childAbs)
  return child === parent || child.startsWith(parent + sep)
}
