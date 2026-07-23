// Pure: build the Stage 2 audit report markdown comparing seed vs final objects_to_create.json.
import { classifyAdvisoryClaims } from './advisoryClaims.mjs'
import { adaptLegacyEntry } from './legacyObjectAdapter.mjs'

const PLANNER_FIELDS = ['scenarios', 'target_location', 'creation_profile', 'when_to_use']

function findOriginal(seed, name) {
  return (seed.strategy_objects || []).find(e => e.name === name)
      || (seed.standalone_files || []).find(e => e.name === name)
}

function countFieldFills(seed, final) {
  const fills = { scenarios: 0, target_location: 0, creation_profile: 0, when_to_use: 0 }
  for (const e of [...(final.strategy_objects || []), ...(final.standalone_files || [])]) {
    if (e.source !== 'seed') continue
    const original = findOriginal(seed, e.name)
    if (!original) continue
    for (const f of PLANNER_FIELDS) {
      const hadBefore = original[f] !== undefined && original[f] !== null
              && !(Array.isArray(original[f]) && original[f].length === 0)
      const hasAfter = e[f] !== undefined && e[f] !== null
              && !(Array.isArray(e[f]) && e[f].length === 0)
      if (!hadBefore && hasAfter) fills[f] += 1
    }
  }
  return fills
}

function buildScenarioIndex(final) {
  const index = new Map()
  for (const e of [...(final.strategy_objects || []), ...(final.standalone_files || [])]) {
    for (const s of e.scenarios || []) {
      if (!index.has(s)) index.set(s, [])
      index.get(s).push(e.name)
    }
  }
  return index
}

// Checklist 2 / Task 7 (release, fix A4) — unwrap a component wrapper ({component_id,
// status, verification: {...}}, the shape atomicUnitCommit.mjs stores) or a bare
// verification record to the fields worth rendering in the audit table.
function unwrapComponent(c) {
  return c?.verification ?? c
}

function formatClaimValue(value) {
  if (value === undefined) return ''
  if (value === null) return 'null'
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function componentTableRows(name, components) {
  return components.map((c) => {
    const record = unwrapComponent(c) || {}
    const status = record.status ?? c.status ?? ''
    const componentId = record.component_id ?? c.component_id ?? ''
    return `| ${name} | ${componentId} | ${status} | ${record.verified_field ?? ''} | ${formatClaimValue(record.observed_value)} | ${record.verified_at ?? ''} | ${record.evidence_ref ?? ''} |`
  })
}

// Checklist 2 / Task 7 (release, fix A4) — per-object component readiness + advisory
// section. A Stage 2 (planning-time) `final` entry ordinarily carries no `components[]`
// yet (creation hasn't run), so this renders nothing in the ordinary flow; it exists so an
// entry that DOES already carry live verification (or cached advisory-only fields — e.g. a
// re-audit against a partially-executed manifest) is never silently dropped from the
// report. Component-aware entries render their table via `classifyAdvisoryClaims`
// directly; entries with no `components[]` at all go through the explicit
// `legacyObjectAdapter.mjs` (which already calls `classifyAdvisoryClaims` internally) —
// "use classifyAdvisoryClaims / the adapter for legacy entries".
function buildComponentReadinessSection(final) {
  const allEntries = [...(final.strategy_objects || []), ...(final.standalone_files || [])]
  const withComponents = allEntries.filter((e) => Array.isArray(e.components) && e.components.length > 0)

  const advisoryLines = []
  for (const e of allEntries) {
    const isLegacy = !Array.isArray(e.components)
    const claims = isLegacy ? (adaptLegacyEntry(e).advisory ?? []) : classifyAdvisoryClaims(e)
    for (const claim of claims) {
      advisoryLines.push(`- ${e.name}: \`${claim.field}\` = ${formatClaimValue(claim.value)} — advisory — no live evidence`)
    }
  }

  if (withComponents.length === 0 && advisoryLines.length === 0) return ''

  const lines = ['', '## Component Readiness', '']
  if (withComponents.length > 0) {
    lines.push('| Object | Component | Status | Verified Field | Observed Value | Verified At | Evidence Ref |')
    lines.push('| --- | --- | --- | --- | --- | --- | --- |')
    for (const e of withComponents) lines.push(...componentTableRows(e.name, e.components))
    lines.push('')
  }
  if (advisoryLines.length > 0) {
    lines.push('### Advisory Claims (no live evidence)')
    lines.push('')
    lines.push(...advisoryLines)
    lines.push('')
  }
  return lines.join('\n')
}

export function buildAuditReport(seed, final, issueKey) {
  if (!seed) return null

  const seedNames = new Set([
    ...((seed.strategy_objects || []).map(e => e.name)),
    ...((seed.standalone_files || []).map(e => e.name)),
  ])
  const auditInferred = [
    ...(final.strategy_objects || []),
    ...(final.standalone_files || []),
  ].filter(e => e.source === 'audit_inferred')

  const fills = countFieldFills(seed, final)
  const totalEnriched = Object.values(fills).reduce((a, b) => a + b, 0)
  const scenarioIndex = buildScenarioIndex(final)

  const lines = []
  lines.push(`# Stage 2 Audit Report — ${issueKey}`)
  lines.push('')
  lines.push('## Summary')
  lines.push('')
  lines.push(`- Seed kept: ${seedNames.size}`)
  lines.push(`- Seed enriched (any field): ${totalEnriched > 0 ? 'yes' : 'no'}`)
  for (const [f, n] of Object.entries(fills)) {
    lines.push(`  - ${f}: ${n}`)
  }
  lines.push(`- Audit-inferred added: ${auditInferred.length}`)
  if (auditInferred.length > 0) {
    lines.push('')
    lines.push('### Audit-inferred entries')
    for (const e of auditInferred) {
      lines.push(`- ${e.name} (${e.object_type || (e.target_path ? 'standalone_file' : 'strategy_object')})`)
    }
  }
  lines.push('')

  lines.push('## Scenario → Objects')
  lines.push('')
  if (scenarioIndex.size === 0) {
    lines.push('_No scenario references found — every entry has an empty scenarios[] array. Either your seed is over-broad or the audit subagent did not link entries to scenarios._')
    const allEntries = [...(final.strategy_objects || []), ...(final.standalone_files || [])]
    if (allEntries.length > 0) {
      lines.push('')
      lines.push(`> ${allEntries.length} entr${allEntries.length === 1 ? 'y has' : 'ies have'} no objects/scenarios linkage (orphan): ${allEntries.map(o => o.name).join(', ')}`)
    }
  } else {
    lines.push('| Scenario | Objects |')
    lines.push('| --- | --- |')
    for (const [s, names] of [...scenarioIndex.entries()].sort()) {
      lines.push(`| ${s} | ${names.join(', ')} |`)
    }
    // Orphan check
    const allEntries = [...(final.strategy_objects || []), ...(final.standalone_files || [])]
    const orphans = allEntries.filter(e => !(e.scenarios || []).length)
    if (orphans.length > 0) {
      lines.push('')
      lines.push(`> ${orphans.length} entr${orphans.length === 1 ? 'y has' : 'ies have'} no objects/scenarios linkage (orphan): ${orphans.map(o => o.name).join(', ')}`)
    }
  }
  lines.push('')

  const componentSection = buildComponentReadinessSection(final)
  if (componentSection) lines.push(componentSection)

  return lines.join('\n')
}
