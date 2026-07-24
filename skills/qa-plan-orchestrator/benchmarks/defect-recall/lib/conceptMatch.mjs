// Pure normalized token/alias matching for structural defect-coverage credit.
// A defect earns direct credit only when ONE scenario's search text (its own lines
// plus its inlined Common Setup dependency chain — see planParser.mjs) carries EVERY
// required concept. Each concept category holds a list of alias GROUPS: all groups
// must match; within a group any single alias phrase suffices. Matching is padded
// whole-phrase containment over punctuation-stripped lowercase text — text/LLM
// similarity never grants credit here (it can only PROPOSE matches upstream, per the
// plan's structural-scoring rule).
export function normalizeText(text) {
  if (typeof text !== 'string') return ''
  return ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
}

function aliasPresent(normText, alias) {
  const normAlias = normalizeText(alias).trim()
  return normAlias !== '' && normText.includes(` ${normAlias} `)
}

function groupMatches(normText, aliasGroup) {
  return aliasGroup.some((alias) => aliasPresent(normText, alias))
}

// Pure: which required concept groups are missing from one search text.
export function missingConcepts(searchText, requiredConcepts) {
  const normText = normalizeText(searchText)
  return Object.entries(requiredConcepts ?? {}).flatMap(([category, groups]) =>
    (groups ?? [])
      .map((group, index) => ({ category, index, aliases: group }))
      .filter(({ aliases }) => !groupMatches(normText, aliases)))
}

// Pure: first scenario carrying every required concept, or null.
export function defectCoverage(scenarios, requiredConcepts) {
  const hit = scenarios.find((scenario) => missingConcepts(scenario.searchText, requiredConcepts).length === 0)
  return { covered: Boolean(hit), by: hit ? hit.title : null }
}
