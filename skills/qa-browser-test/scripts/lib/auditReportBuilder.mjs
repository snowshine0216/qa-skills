// Pure: build the Stage 2 audit report markdown comparing seed vs final objects_to_create.json.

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

  return lines.join('\n')
}
