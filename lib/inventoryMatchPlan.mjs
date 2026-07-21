// Pure helpers for the inventory reuse search. No I/O.
//
// When an environment is given, the dep-classifier search looks across the whole
// environments/<env-id>/inventory/ shard store — reached only through the
// strategy-object-inventory `queryVerb`, never by reading files directly — for any existing object
// that could satisfy a planned fixture, not only objects already tagged with the feature under
// test. These pure functions
// derive the search keywords from the plan's `## Pre-Requisites` section and merge the resulting
// candidate groups deterministically; the I/O (env-id resolution + inventory query) lives in each
// consumer. Shared by qa-plan-orchestrator (Phase 7, objectsManifestEmitter.mjs) and qa-browser-test
// (Stage 2, inventoryQuery.mjs) per the CLAUDE.md "used by 2+ skills -> lib/" decision guide.

// Extract the body of the plan's `## Pre-Requisites` section, or '' when absent. Mirrors the
// section regex in objectsManifestEmitter.
export function preRequisitesText(planText) {
  const m = String(planText ?? '').match(/(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|$)/)
  return m ? m[2] : ''
}

const isSeparatorCell = (cell) => /^:?-{2,}:?$/.test(cell)
const isHeaderCell = (cell) => /^(fixture\s*name|fixture|name)$/i.test(cell)

// Pull the DECLARED fixture names out of the Pre-Requisites section — table first-column data
// cells plus inline `code`/**bold** spans. Deliberately ignores `### Test Reports`-style category
// headings and table headers so generic structural words (Reports, Shape, Purpose) don't pollute
// the keyword search and match every object's `Shared Reports/...` folder.
export function extractFixtureNames(planText) {
  const section = preRequisitesText(planText)
  if (!section) return []
  const names = new Set()
  for (const raw of section.split('\n')) {
    const line = raw.trim()
    if (!line.startsWith('|')) continue
    const first = (line.split('|').slice(1, -1)[0] ?? '').trim()
    if (!first || isSeparatorCell(first) || isHeaderCell(first)) continue
    names.add(first)
  }
  // Code/bold spans hold fixture names, but the same syntax also wraps target_location paths.
  // A span containing a slash is a path, not a fixture name — skip it so the generic
  // `Shared Reports/...` folder tokens don't pollute the keyword search.
  const addSpan = (raw) => { const v = raw.trim(); if (v && !v.includes('/')) names.add(v) }
  for (const m of section.matchAll(/`([^`]+)`/g)) addSpan(m[1])
  for (const m of section.matchAll(/\*\*([^*]+)\*\*/g)) addSpan(m[1])
  return [...names].filter(Boolean)
}

// Search keywords = the feature id plus the declared fixture names. queryCore tokenizes and ranks
// by overlap, so a specific fixture name ("Blank Report") surfaces a reusable object across the
// whole env inventory while a generic structural word does not.
export function buildInventoryKeywords(featureId, planText) {
  return [String(featureId ?? '').trim(), ...extractFixtureNames(planText)].filter(Boolean).join('\n')
}

const dedupeKey = (o) => `${String(o?.folder_path ?? '').toLowerCase()}\n${String(o?.name ?? '').toLowerCase()}`

// Concatenate candidate groups in priority order (feature matches first, then keyword matches),
// dedupe on (folder_path, name) case-insensitively, and cap at `limit`.
export function mergeInventoryMatches(groups, limit = 30) {
  const seen = new Set()
  const out = []
  for (const group of groups ?? []) {
    for (const row of group ?? []) {
      const key = dedupeKey(row)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(row)
      if (out.length >= limit) return out
    }
  }
  return out
}
