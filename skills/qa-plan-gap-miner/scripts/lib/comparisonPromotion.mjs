import { createHash } from 'node:crypto'
import { serialize } from '../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs'
import { FACET_REGISTRY } from '../../../strategy-knowledge/scripts/lib/article-schema/facetRegistry.mjs'
import { normalizeTargetCategory } from '../../../strategy-knowledge/scripts/lib/xf-reservoir/xfArticleFrontmatter.mjs'
import { assessGeneralizability } from './generalizability.mjs'

const stableValue = value => Array.isArray(value)
  ? value.map(stableValue)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]))
    : value

const digest = value => `sha256:${createHash('sha256').update(JSON.stringify(stableValue(value))).digest('hex')}`
const strings = value => Array.isArray(value) ? [...new Set(value.map(String))].sort() : []
const slug = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

const facetErrors = facets => Object.entries(facets ?? {}).flatMap(([field, values]) => {
  const allowed = FACET_REGISTRY[field]
  if (!allowed) return [`unknown facet field ${field}`]
  return strings(values).filter(value => !allowed.includes(value)).map(value => `${field} contains unknown value ${value}`)
})

const rowErrors = row => {
  const normalized = normalizeTargetCategory(row?.target_category)
  return [
    ...(normalized.error ? [normalized.error] : []),
    ...(strings(row?.applies_to_keywords).length === 0 ? ['applies_to_keywords is required'] : []),
    ...(String(row?.scenario_template ?? '').trim() ? [] : ['scenario_template is required']),
    ...(strings(row?.acceptance_invariants).length === 0 ? ['acceptance_invariants are required'] : []),
    ...facetErrors(row?.facets),
  ]
}

const articleBody = row => [
  '## Reusable behavior and risk', '', row.behavior_risk, '',
  '## Source evidence', '', ...strings(row.evidence).map(item => `- ${item}`), '',
].join('\n')

const buildProposal = (input, row) => {
  const patternId = `xf_${slug(row.title || row.scenario_id)}`
  const targetCategory = normalizeTargetCategory(row.target_category).value
  const facets = Object.fromEntries(Object.entries(row.facets ?? {}).map(([key, value]) => [key, strings(value)]))
  const frontmatter = {
    pattern_id: patternId,
    title: row.title,
    type: 'cross_functional',
    status: 'staging',
    created_by: 'qa-plan-gap-miner',
    owner: 'qa-plan-gap-miner',
    source_feature: input.source_feature,
    source_artifacts: strings(input.source_artifacts),
    available_at: input.available_at,
    tier: 'domain_tagged',
    applies_to_keywords: strings(row.applies_to_keywords),
    minimum_keyword_overlap: 2,
    applies_when: strings(row.applies_when),
    applies_when_logic: 'any',
    placeholders: row.substitution_slots.map(slot => slot.name),
    target_category: targetCategory,
    scenario_template: row.scenario_template,
    acceptance_invariants: strings(row.acceptance_invariants),
    ...facets,
  }
  const article = { ...frontmatter, markdown: serialize(frontmatter, articleBody(row)) }
  const semantic = digest({ article: frontmatter, behavior_risk: row.behavior_risk })
  const proposalDigest = digest({ source_artifacts: strings(input.source_artifacts), semantic_digest: semantic, article })
  return {
    schema_version: 1,
    proposal_id: `xf-proposal:${proposalDigest}`,
    proposal_digest: proposalDigest,
    semantic_digest: semantic,
    owner: 'qa-plan-gap-miner',
    status: 'staging',
    approval_required: true,
    available_at: input.available_at,
    source_feature: input.source_feature,
    source_artifacts: strings(input.source_artifacts),
    source_scenario_id: row.scenario_id,
    substitution_schema: row.substitution_slots.map(slot => ({ ...slot })),
    article,
  }
}

const contractErrors = input => [
  ...(input?.schema_version === 1 ? [] : ['schema_version must be 1']),
  ...(String(input?.source_feature ?? '').trim() ? [] : ['source_feature is required']),
  ...(Array.isArray(input?.source_artifacts) && input.source_artifacts.length >= 2
    ? [] : ['source_artifacts must contain source and golden lineage']),
  ...(Number.isFinite(Date.parse(input?.available_at)) ? [] : ['available_at must be an ISO timestamp']),
  ...(Array.isArray(input?.missing_scenarios) ? [] : ['missing_scenarios must be an array']),
]

export function promotePlanComparison(input) {
  const errors = contractErrors(input)
  if (errors.length > 0) return { proposals: [], rejected: [], errors }
  const proposals = []
  const rejected = []
  for (const row of input.missing_scenarios) {
    const general = assessGeneralizability(row, { sourceFeature: input.source_feature })
    const reasons = [...general.reasons, ...rowErrors(row)]
    if (reasons.length > 0) rejected.push({ scenario_id: row.scenario_id, reasons })
    else proposals.push(buildProposal(input, row))
  }
  return { proposals, rejected, errors: [] }
}
