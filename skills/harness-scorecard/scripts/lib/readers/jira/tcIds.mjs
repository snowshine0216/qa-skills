// The TC ids a defect ticket names (SPEC-by-function §2 "Defect filing join"). Pure.
// Reads the summary and description in memory and returns only the matched ids; the ticket
// text itself never leaves this module.

// `BCIN-9416_12` (Jira-key TC) or `TC85100_3` / `TC99554` (legacy id, 4+ digits).
const TC_ID = /(?<![A-Za-z0-9_-])(?:[A-Z][A-Z0-9]+-\d+_\d+|TC\d{4,}(?:_\d+)?)(?![A-Za-z0-9_])/g

// Inline nodes inside these join without a separator, so `BCIN-9416_` + `12` (a mark split) stays whole.
const INLINE_PARENTS = new Set(['paragraph', 'heading', 'codeBlock'])

// Deeper nesting than this is ignored rather than recursed into (no stack overflow on odd input).
const MAX_DEPTH = 64

// Atlassian document format (or a plain string) → text.
export const adfText = (node, depth = 0) => {
  if (typeof node === 'string') return node
  if (node === null || typeof node !== 'object' || depth > MAX_DEPTH) return ''
  if (typeof node.text === 'string') return node.text
  // A leaf with no text (hardBreak, mention, emoji, status) separates the ids around it; its own
  // attributes (a mention's name) are never read.
  if (!Array.isArray(node.content)) return ' '
  const children = node.content.map((child) => adfText(child, depth + 1))
  return children.join(INLINE_PARENTS.has(node.type) ? '' : '\n')
}

export const tcIdsIn = (summary, description) =>
  [...new Set(`${adfText(summary)}\n${adfText(description)}`.match(TC_ID) ?? [])].sort()

// Text-search issues → Map key → TC ids (only keys that name at least one). The issues are
// dropped here; nothing but the ids leaves this module.
export const tcIdsByKey = (issues) => new Map((issues ?? [])
  .filter((i) => typeof i?.key === 'string')
  .map((i) => [i.key, tcIdsIn(i.fields?.summary, i.fields?.description)])
  .filter(([, ids]) => ids.length > 0))
