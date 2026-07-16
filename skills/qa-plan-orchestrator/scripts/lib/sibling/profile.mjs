// Retrieval profile builder + stable profile hash (spec §4, plan Task 4).
// Pure: composes tokenize.mjs + canonicalJson.mjs, never mutates inputs.

import { tokenize, extractPhrases, distinctiveTokens, GENERIC_TOKENS } from './tokenize.mjs'
import { canonicalize, sha256Hex } from './canonicalJson.mjs'

function dedupePreserveOrder(items) {
  const seen = new Set()
  const result = []
  for (const item of items) {
    if (seen.has(item)) continue
    seen.add(item)
    result.push(item)
  }
  return result
}

// Deterministic "value" sources (labels/components) get their whole token
// span counted as a phrase candidate (spec §4: "plus normalized
// label/component values containing two or more tokens").
function toValueSources(tokenLists) {
  return tokenLists.filter((tokens) => tokens.length > 0).map((tokens) => ({ tokens, wholeValue: true }))
}

function toTextSources(tokenLists) {
  return tokenLists.filter((tokens) => tokens.length > 0).map((tokens) => ({ tokens, wholeValue: false }))
}

// Wave A surface_tokens: a deterministic hyphen-joined slug of each
// tokenized label/component value (e.g. "Library_Report" -> "library-report").
// The full registry-driven "platform/object pair" recognition named in
// spec §4 is out of scope here — no registry input is threaded through this
// interface yet — so surface_tokens is limited to normalized label/component
// slugs pending that registry wiring.
function toSurfaceSlug(tokens) {
  return tokens.join('-')
}

export function buildRetrievalProfile({ currentKey, summary, labels, components, childSummaries }) {
  const summaryTokens = tokenize(summary || '')
  const childTokenLists = (childSummaries || []).map((s) => tokenize(s))
  const labelTokenLists = (labels || []).map((l) => tokenize(l))
  const componentTokenLists = (components || []).map((c) => tokenize(c))

  const phrases = extractPhrases([{ tokens: summaryTokens, wholeValue: false }], { generic: GENERIC_TOKENS })

  const childPhrases = extractPhrases(toTextSources(childTokenLists), { generic: GENERIC_TOKENS })

  const allTokens = [
    ...summaryTokens,
    ...childTokenLists.flat(),
    ...labelTokenLists.flat(),
    ...componentTokenLists.flat(),
  ]

  const surfaceValuePhrases = extractPhrases(
    [...toValueSources(labelTokenLists), ...toValueSources(componentTokenLists)],
    { generic: GENERIC_TOKENS },
  )

  const surfaceSlugs = [...labelTokenLists, ...componentTokenLists]
    .filter((tokens) => tokens.length > 0)
    .map(toSurfaceSlug)

  return {
    current_key: currentKey || null,
    phrases,
    distinctive_tokens: distinctiveTokens(allTokens, { generic: GENERIC_TOKENS }),
    surface_tokens: dedupePreserveOrder([...surfaceSlugs, ...surfaceValuePhrases]),
    generic_tokens: dedupePreserveOrder(allTokens.filter((t) => GENERIC_TOKENS.has(t))),
    child_phrases: childPhrases,
  }
}

// SHA-256 of RFC 8785 canonical JSON over the profile's public shape plus
// the metadata schema version. No timestamps or local paths are part of the
// profile shape, so none leak into the hash.
export function profileHash(profile, { schemaVersion }) {
  return sha256Hex(canonicalize({ ...profile, _schema: schemaVersion }))
}
