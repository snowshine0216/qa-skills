const REQUIRED_LAYERS = Object.freeze([
  'EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery',
  'Regression / Known Risks', 'Compatibility', 'Security', 'i18n',
  'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions',
  'Platform', 'Upgrade', 'UI Responsive', 'Pendo',
])

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const list = (value) => Array.isArray(value) ? value : []

function structuralGaps(content, templateSha256, featureId = 'BCIN-8194') {
  const gaps = []
  const titleGap = featureId === 'BCIN-8194' ? 'missing BCIN-8194 plan title' : `missing ${featureId} plan title`
  if (!new RegExp(`^Feature QA Plan \\(${escape(featureId)}\\)\\s*$`, 'm').test(content)) gaps.push(titleGap)
  if (!/^## Pre-Requisites\s*$/m.test(content)) gaps.push('missing ## Pre-Requisites')
  if (!/^\s+\* <P[0-3]> /m.test(content)) gaps.push('no prioritized scenarios')
  if (templateSha256 && !content.includes(`template_sha256: ${templateSha256}`)) gaps.push(`missing template digest: ${templateSha256}`)
  for (const layer of REQUIRED_LAYERS) {
    if (!new RegExp(`^- ${escape(layer)}\\s*$`, 'm').test(content)) gaps.push(`missing canonical layer: ${layer}`)
  }
  if (/<(?:FEATURE_ID|Object-Type-[AB]|fixture name|minimal shape|purpose tag|user fixture|profile description)>/i.test(content)) {
    gaps.push('unresolved template placeholder')
  }
  return gaps
}

function traceabilityGaps(content, brief, requiredFamilies) {
  const gaps = []
  for (const family of requiredFamilies) {
    if (!new RegExp(`^\\|\\s*${escape(family)}\\s*\\|`, 'mi').test(content)) gaps.push(`missing source traceability: ${family}`)
  }
  const risks = list(brief?.risks).map(({ id }) => id).filter(Boolean)
  for (const id of risks) if (!content.includes(id)) gaps.push(`missing analysis risk: ${id}`)
  for (const { lens_id } of list(brief?.lens_dispositions)) {
    if (!new RegExp(`^\\|\\s*${escape(lens_id)}\\s*\\|`, 'mi').test(content)) gaps.push(`missing lens disposition: ${lens_id}`)
  }
  return { gaps, retained: risks.filter((id) => content.includes(id)) }
}

function scenarioTitles(content) {
  return new Set([...content.matchAll(/^\s+\* <P[0-3]> (.+?)\s*$/gm)].map((match) => match[1]))
}

function journeyGaps(content) {
  const gaps = []
  const heading = content.match(/^## Journey Synthesis Table\s*$/m)
  if (!heading) return ['missing ## Journey Synthesis Table']
  if (/(^|[^-])->/.test(content)) gaps.push('ASCII journey arrow is forbidden')
  const titles = scenarioTitles(content)
  const section = content.slice(heading.index + heading[0].length).split(/^## /m)[0]
  const rows = section.split('\n')
    .filter((line) => /^\|.*\|\s*$/.test(line))
    .map((line) => line.slice(1, line.lastIndexOf('|')).split('|').map((cell) => cell.trim()))
    .filter((cells) => cells.length >= 6 && cells[0] !== 'journey_name' && !/^---/.test(cells[0]))
  if (rows.length === 0) gaps.push('Journey Synthesis Table has no data rows')
  for (const cells of rows) {
    for (const chain of cells.slice(1, 4)) {
      if (['—', 'N/A'].includes(chain)) continue
      for (const segment of chain.split('→').map((part) => part.trim()).filter(Boolean)) {
        if (!titles.has(segment)) gaps.push(`unknown journey segment: ${segment}`)
      }
    }
  }
  return gaps
}

export function validateDynamicPlan(text, { brief = {}, requiredFamilies = [], templateSha256 = null, featureId = 'BCIN-8194' } = {}) {
  const content = String(text ?? '')
  const traceability = traceabilityGaps(content, brief, requiredFamilies)
  const blockingGaps = [...new Set([
    ...structuralGaps(content, templateSha256, featureId),
    ...traceability.gaps,
    ...journeyGaps(content),
  ])]
  return {
    blocking_gaps: blockingGaps,
    deterministic_quality: blockingGaps.length === 0 ? 1 : 0,
    retained_risk_ids: traceability.retained,
  }
}
