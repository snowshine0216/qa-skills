// Pure scoring of a reviewed fact manifest (fixtures/source-facts.json)
// against the REAL article's POST-SUBTRACTION machine stanzas, as returned
// by the production readCapabilityMatrixArticle (plan 2026-07-16 v5, Item
// 6.2). No I/O here -- the caller reads the article and passes `stanzas`.
//
// Three of this suite's four hard gates live here:
//   fact_recall            -- every confirmed fact's (dimension,value) is in
//                              the article's machine stanzas
//   unsupported_confirmed  -- every machine-stanza (dimension,value) pair is
//                              backed by a confirmed fact
//   misplaced_unconfirmed  -- no unconfirmed-labeled (dimension,value) is
//                              still sitting in the machine block

function normalizeValue(v) {
  return String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
}

function pairKey(dimension, value) {
  return `${dimension}::${normalizeValue(value)}`
}

function stanzaPairSet(stanzas) {
  const pairs = new Set()
  for (const s of stanzas || []) {
    for (const v of s.values || []) pairs.add(pairKey(s.id, v))
  }
  return pairs
}

function gateRow(ok, value, threshold, unit, detail) {
  return { ok, value, threshold, unit, detail }
}

export function scoreFactRecall(facts, stanzas) {
  const pairs = stanzaPairSet(stanzas)
  const confirmed = (facts || []).filter((f) => f.expected_status === 'confirmed')
  const missing = confirmed.filter((f) => !pairs.has(pairKey(f.dimension, f.value)))
  const matchedCount = confirmed.length - missing.length
  const value = confirmed.length === 0 ? 0 : matchedCount / confirmed.length
  return gateRow(
    confirmed.length > 0 && missing.length === 0,
    value,
    1,
    'ratio',
    missing.length === 0
      ? `${matchedCount}/${confirmed.length} confirmed facts found in the article's machine stanzas`
      : `MISSING from article machine stanzas: ${missing.map((f) => `${f.dimension}:${f.value}`).join(', ')}`,
  )
}

export function scoreUnsupportedConfirmed(facts, stanzas) {
  const confirmedPairs = new Set(
    (facts || []).filter((f) => f.expected_status === 'confirmed').map((f) => pairKey(f.dimension, f.value)),
  )
  const unsupported = []
  for (const s of stanzas || []) {
    for (const v of s.values || []) {
      const key = pairKey(s.id, v)
      if (!confirmedPairs.has(key)) unsupported.push(`${s.id}:${v}`)
    }
  }
  return gateRow(
    unsupported.length === 0,
    unsupported.length,
    0,
    'unsupported machine-stanza values',
    unsupported,
  )
}

export function scoreMisplacedUnconfirmed(facts, stanzas) {
  const pairs = stanzaPairSet(stanzas)
  const misplaced = (facts || [])
    .filter((f) => f.expected_status === 'unconfirmed')
    .filter((f) => pairs.has(pairKey(f.dimension, f.value)))
    .map((f) => `${f.dimension}:${f.value}`)
  return gateRow(
    misplaced.length === 0,
    misplaced.length,
    0,
    'unconfirmed facts still in machine block',
    misplaced,
  )
}
