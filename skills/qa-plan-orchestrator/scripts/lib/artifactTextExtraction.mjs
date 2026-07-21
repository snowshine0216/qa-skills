// Text-extraction fidelity for the capability-evidence lane (ADR 0025 §4).
// Extracted from capabilityDraftPersistHelpers.mjs (batch-1 decomposition).
//
// `artifactExcerptText` is the ONE definition of "the excerpt text the
// draft-resolver saw". This lives here, shared, because two modules must
// agree on it byte-for-byte or the lane rejects honest articles:
// ensureCapabilityEvidence.mjs renders the prompt from it, and
// capabilityDraftPersist.mjs validates each assertion_span against it. The
// agent can only quote what the prompt showed it, so validating against
// anything else (e.g. the raw HTML bytes it never saw) fails every
// HTML-grounded row. Keep these two callers on this one function.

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

// Pure: does this artifact look like a full HTML document? Narrow on PURPOSE,
// because a false positive silently runs a Markdown export through the tag
// stripper and collapses its tables and newlines.
//
// The marker must be STRUCTURAL, not merely present: a doctype, a
// document-level tag that OPENS a line, or a document-level tag that is
// actually CLOSED. Matching `<body>` anywhere caught every Confluence page that
// merely writes the word `<body>` in prose or in a table cell — which is
// exactly the corpus this lane fetches.
//
// The paired-tag arm exists so a minified document whose first line begins with
// a comment (`<!-- ... --><html>…`) is still recognised: prose that mentions
// `<html>` essentially never also writes `</html>`.
export function looksLikeHtml(text) {
  const head = String(text ?? '').slice(0, 4096)
  if (/^[ \t]*<!doctype\s+html/im.test(head)) return true
  if (/^[ \t]*<(?:html|head|body)[\s>]/im.test(head)) return true
  return /<(html|head|body)[\s>][\s\S]*<\/\1>/i.test(head)
}

// Pure: reduce an HTML document to the text a reader would actually see.
// Block-level closers become newlines so headings/list items keep their own
// lines instead of collapsing into one run-on paragraph.
export function htmlToText(html) {
  return String(html ?? '')
    // Element bodies that are never prose. Paired-only on purpose: an unpaired
    // opener means the source was already truncated, and stripping to
    // end-of-string there would discard real evidence after it.
    .replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article|td|th)>/gi, '\n')
    // Only sequences that actually OPEN like a tag. The old /<[^>]+>/ treated
    // any `<`..`>` span as markup, so ordinary technical prose — `if a < b and
    // c > d` — had the whole clause between the operators deleted, with no
    // marker. Requiring a letter (or `/`, `!`, `?`) immediately after `<` keeps
    // comparisons and arrows intact while still stripping real tags. `<b>` in
    // prose remains ambiguous with the bold tag; that is the accepted limit.
    .replace(/<[!?/]?[a-zA-Z][^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n[^\S\n]*(?:\n[^\S\n]*)+/g, '\n')
    .trim()
}

// Pure: THE single definition of "the excerpt text the draft-resolver saw".
// See the file header — capabilityPromptExcerpts.mjs and
// ensureCapabilityEvidence.mjs render the prompt from it, and
// capabilityDraftPersist.mjs validates each assertion_span against it.
export function artifactExcerptText(raw) {
  const text = String(raw ?? '')
  return looksLikeHtml(text) ? htmlToText(text) : text
}
