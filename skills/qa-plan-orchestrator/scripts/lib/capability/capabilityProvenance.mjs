// Pure: contextual capability-consumption proof (Gap 4, plan Item 4).
//
// `used` used to mean "some spine dimension's id matched a stanza id". Because
// `object-type` is both a taxonomy axis and an article stanza id, a
// taxonomy-authored dimension credited the article and vacuously satisfied the
// parity-evidence gate — the article was never actually consulted.
//
// A citation token alone is no better: it is spoofable by copying
// `capability:<slug>#<stanza>` onto an unrelated dimension. Consumption is
// therefore proven only when all three hold for the SAME carrying row:
//   1. the token names this slug and a real stanza,
//   2. the dimension id is that stanza's id or a per-axis expansion of it,
//   3. its emitted values are a NON-EMPTY SUBSET of that stanza's values.
//
// Stanzas arrive post-`subtractUnconfirmedValues`, so an unconfirmed value can
// never be consumed. Returns consumed {stanzaId, dimensionId, values} PAIRS —
// never bare stanza ids, which cannot tell "cited it" from "reproduced it".
import { normalizeValue, perAxisDimensionId, spineValueString } from '../spine/spineValueNormalizers.mjs'

const TOKEN_RE = /capability:([a-z0-9-]+)#([a-z0-9-]+)/gi

const uniqueTokens = (text) => {
  const seen = new Map()
  for (const m of String(text ?? '').matchAll(TOKEN_RE)) seen.set(m[0].toLowerCase(), { slug: m[1], stanzaId: m[2] })
  return [...seen.values()]
}

// Pure: validate one carrying row against the cited stanza.
//
// The id rule differs by kind, because the two express membership differently.
// A DIMENSION claims to BE the stanza (or a per-axis slice of it), so its id must
// match. A PLATFORM entry claims one stanza VALUE — its token — and lives in
// platform_matrix rather than dimensions, so it has no stanza-shaped id to match;
// the token itself carries the proof, and the synthetic `platform:<token>` id
// only records which entry proved it.
function checkRow({ token, kind, dimensionId, values, stanzaById, slug }) {
  const fail = (reason) => ({ error: { token: `capability:${token.slug}#${token.stanzaId}`, dimensionId, reason } })
  if (token.slug.toLowerCase() !== String(slug).toLowerCase()) return fail('wrong-slug')
  const stanza = stanzaById.get(token.stanzaId)
  if (!stanza) return fail('unknown-stanza')

  if (kind === 'dimension') {
    const validIds = [stanza.id, ...(stanza.axes || []).map((axis) => perAxisDimensionId(stanza.id, axis))]
    if (!validIds.includes(dimensionId)) return fail('id-mismatch')
  }

  if (!Array.isArray(values) || values.length === 0 || values.some((v) => !String(v ?? '').trim())) return fail('values-empty')
  const allowed = new Set(stanza.values.map(normalizeValue))
  if (!values.every((v) => allowed.has(normalizeValue(v)))) return fail('values-not-subset')

  return { consumed: { stanzaId: stanza.id, dimensionId, values } }
}

// Pure: every row that carries at least one capability token, projected into a
// single shape. A platform entry's `token` IS its single emitted value, and its
// synthetic dimension id records which entry proved consumption.
function carryingRows(spine) {
  const dims = (Array.isArray(spine?.dimensions) ? spine.dimensions : [])
    .filter((d) => d && typeof d === 'object')
    // d.values[] entries are bare strings (legacy) OR value-metadata objects
    // (coverageSpine.mjs, Task 4B) — unwrap to the value STRING here, at
    // ingestion, so every downstream consumer (checkRow's subset check,
    // dedupeConsumed's key) compares real strings instead of stringifying a
    // rich object to the same "[object Object]" regardless of its content.
    .map((d) => ({ kind: 'dimension', tokens: uniqueTokens(d.source), dimensionId: d.id, values: (Array.isArray(d.values) ? d.values : []).map(spineValueString) }))
  const platforms = (Array.isArray(spine?.platform_matrix) ? spine.platform_matrix : [])
    .filter((e) => e && typeof e === 'object')
    .map((e) => ({ kind: 'platform', tokens: uniqueTokens(e.provenance), dimensionId: `platform:${e.token}`, values: [e.token] }))
  return [...dims, ...platforms].filter((r) => r.tokens.length > 0)
}

export function validateCapabilityProvenance({ spine, slug, stanzas }) {
  if (!slug) return { consumed: [], errors: [] }
  const stanzaById = new Map((Array.isArray(stanzas) ? stanzas : []).filter((s) => s && s.id).map((s) => [s.id, s]))

  const results = carryingRows(spine).map((row) => {
    const checks = row.tokens.map((token) => checkRow({ token, kind: row.kind, dimensionId: row.dimensionId, values: row.values, stanzaById, slug }))
    // Atomic per row: one bad token rejects the whole row, so a valid token can
    // never launder an invalid one sitting beside it.
    const errors = checks.filter((c) => c.error).map((c) => c.error)
    return errors.length > 0 ? { errors } : { consumed: checks.map((c) => c.consumed) }
  })

  return {
    consumed: dedupeConsumed(results.flatMap((r) => r.consumed || [])),
    errors: results.flatMap((r) => r.errors || []),
  }
}

// Pure: canonical dedupe by (stanzaId, dimensionId, normalized values) while
// preserving the first row's DISPLAY values.
function dedupeConsumed(rows) {
  const seen = new Map()
  for (const row of rows) {
    // The delimiters below are written as \u0000 / \u0001 ESCAPES, never as raw
    // control bytes: a raw NUL makes this file binary to git and grep, so its
    // diff renders as "Bin 0 -> N bytes" and it becomes unreviewable in a PR.
    // They are safe as key separators because normalizeValue strips to [a-z0-9],
    // so neither can occur inside a field and the composite key is unambiguous.
    const key = `${row.stanzaId}\u0000${row.dimensionId}\u0000${row.values.map(normalizeValue).sort().join('\u0001')}`
    if (!seen.has(key)) seen.set(key, row)
  }
  return [...seen.values()]
}
