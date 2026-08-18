import { coverageLenses } from './coverageLenses.mjs'

const REQUIRED_FAMILIES = Object.freeze(['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'])
const list = (value) => Array.isArray(value) ? value : []
const text = (value) => typeof value === 'string' ? value.trim() : ''

function sourceErrors(brief, requiredFamilies = REQUIRED_FAMILIES) {
  const rows = list(brief?.source_families)
  const ids = new Set(rows.map(({ id }) => id))
  return requiredFamilies.filter((id) => !ids.has(id)).map((id) => `missing source family: ${id}`)
}

function riskErrors(brief) {
  return list(brief?.risks).flatMap((risk) => {
    const id = text(risk?.id) || 'risk'
    return list(risk?.source_refs).length === 0 ? [`${id} requires source_refs`] : []
  })
}

function lensErrors(brief) {
  const required = coverageLenses().map(({ id }) => id)
  const rows = list(brief?.lens_dispositions)
  const known = new Set(required)
  const errors = rows.filter(({ lens_id }) => !known.has(lens_id)).map(({ lens_id }) => `unknown lens: ${lens_id}`)
  const byId = new Map(rows.map((row) => [row.lens_id, row]))
  for (const id of required) {
    const row = byId.get(id)
    if (!row) {
      errors.push(`missing lens disposition: ${id}`)
      continue
    }
    if (row.status === 'not_applicable' && !text(row.reason)) errors.push(`${id} not_applicable requires reason`)
    if (row.status === 'not_applicable' && list(row.source_refs).length === 0) errors.push(`${id} not_applicable requires source_refs`)
    if (!['covered', 'not_applicable'].includes(row.status)) errors.push(`${id} has invalid status: ${row.status}`)
  }
  return errors
}

export function validateCoverageBrief(value, { expectedFeatureId = 'BCIN-8194', requiredFamilies = REQUIRED_FAMILIES } = {}) {
  const brief = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const errors = [
    ...(brief.schema_version === '1.0.0' ? [] : ['schema_version must be 1.0.0']),
    ...(brief.feature_id === expectedFeatureId ? [] : [`feature_id must be ${expectedFeatureId}`]),
    ...sourceErrors(brief, requiredFamilies),
    ...riskErrors(brief),
    ...lensErrors(brief),
  ]
  return { ok: errors.length === 0, errors, brief: errors.length === 0 ? value : brief }
}

export function renderCoverageBrief(brief) {
  const risks = list(brief?.risks).map((risk) => `- ${risk.id} <${risk.priority}> — ${risk.statement} (${list(risk.source_refs).join('; ')})`).join('\n')
  const lenses = list(brief?.lens_dispositions).map((row) => `| ${row.lens_id} | ${row.status} | ${row.reason} | ${list(row.source_refs).join('; ')} |`).join('\n')
  return `# ${brief.feature_id} Coverage Brief\n\n## Risks\n\n${risks}\n\n## Lens Dispositions\n\n| lens_id | status | reason | source_refs |\n|---|---|---|---|\n${lenses}\n`
}
