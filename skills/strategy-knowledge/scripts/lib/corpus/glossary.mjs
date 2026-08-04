import { createHash } from 'node:crypto'

const TOKEN = /^[A-Za-z][A-Za-z0-9]*$/
const canonicalEntry = entry => ({
  entry_id: String(entry.entry_id), abbreviation: String(entry.abbreviation),
  expansion: String(entry.expansion), version: Number(entry.version), status: String(entry.status),
})
const canonicalEntries = entries => entries.map(canonicalEntry)
  .sort((left, right) => left.abbreviation.toLowerCase().localeCompare(right.abbreviation.toLowerCase()))
const digest = value => `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function validateGlossary(glossary) {
  if (glossary?.schema_version !== 1 || !Array.isArray(glossary.entries)) throw new Error('Glossary schema version 1 and entries are required')
  const seen = new Set()
  for (const entry of glossary.entries) {
    if (!entry.entry_id || !TOKEN.test(entry.abbreviation) || !String(entry.expansion ?? '').trim()) throw new Error('Glossary entry is invalid')
    if (!Number.isSafeInteger(entry.version) || entry.version < 1) throw new Error('Glossary entry version must be positive')
    if (!['active', 'archived'].includes(entry.status)) throw new Error('Glossary entry status is invalid')
    const token = entry.abbreviation.toLowerCase()
    if (seen.has(token)) throw new Error(`Duplicate glossary abbreviation: ${entry.abbreviation}`)
    seen.add(token)
  }
  return glossary
}

export function snapshotGlossary(glossary) {
  validateGlossary(glossary)
  const projection = { schema_version: 1, entries: canonicalEntries(glossary.entries) }
  return Object.freeze({ ...projection, digest: digest(projection) })
}

export function expandGlossaryTokens({ text, glossarySnapshot }) {
  const active = glossarySnapshot.entries.filter(entry => entry.status === 'active')
    .sort((left, right) => right.abbreviation.length - left.abbreviation.length || left.abbreviation.localeCompare(right.abbreviation))
  if (!active.length) return { expandedText: String(text), matches: [] }
  const byToken = new Map(active.map(entry => [entry.abbreviation.toLowerCase(), entry]))
  const pattern = active.map(entry => escapeRegExp(entry.abbreviation)).join('|')
  const matches = []
  const expandedText = String(text).replace(new RegExp(`(?<![A-Za-z0-9])(?:${pattern})(?![A-Za-z0-9])`, 'gi'), (matched, offset) => {
    const entry = byToken.get(matched.toLowerCase())
    matches.push({ entry_id: entry.entry_id, version: entry.version, abbreviation: entry.abbreviation, matched_text: matched, offset })
    return `${matched} (${entry.expansion})`
  })
  return { expandedText, matches, glossary_digest: glossarySnapshot.digest }
}
