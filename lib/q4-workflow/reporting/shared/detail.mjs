export const escapeCell = value => String(value ?? 'unknown').replaceAll('|', '\\|').replaceAll('\n', ' ')
const fact = value => value.state === 'known' ? `known:${value.value}` : value.state
export const censusRows = projection => projection.census.map(row =>
  '| ' + [row.unitId, row.workId, row.disposition, fact(row.membership), fact(row.applicability), row.surface].map(escapeCell).join(' | ') + ' |')
export const sourceLinks = projection => projection.bindings.map(ref => `q4:${ref.id}@${ref.revisionId}#${ref.digest}`)
const sourceValue = value => typeof value === 'string' ? value : value?.state ?? 'unknown'
export const sourceRows = projection => projection.sources.map(source => '| ' + [source.sourceId, source.owner,
  sourceValue(source.version), sourceValue(source.asOf), source.extractedAt, source.status,
  sourceValue(source.sha256)].map(escapeCell).join(' | ') + ' |')

export function requiredFacts(projection) {
  return { censusRows: censusRows(projection), sourceLinks: sourceLinks(projection), sourceRows: sourceRows(projection),
    goalNames: projection.goals.map(goal => goal.name),
    limitation: 'These are deterministic source facts for authoring, not complete report synthesis.' }
}
