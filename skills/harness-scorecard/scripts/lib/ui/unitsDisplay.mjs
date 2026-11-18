// Which units a "Show the N behind this" panel lists (SPEC-unit-details §2.2). Pure data plus one
// pure shaper. Most rates list every unit; a hits-only rate lists its hits under its own label and
// counts the rest in one line, because only the hits need a person's attention.
// A rate with a population line (customer escapes) also shows that population as a Jira filter.
const HITS_ONLY = Object.freeze({
  'verify.fallback': { hitsLabel: 'Handed to a person (block)', notListedText: 'decided by the AI (pass or fail), not listed' },
  'escape.rate': { hitsLabel: 'Customer escapes', notListedText: 'defects with no customer escape, not listed', population: true },
})

// groups: { hits, misses, pending, leftOut } as /api/rows lists them; population: { jql, note } or
// null → the body to send.
export const shapeGroups = (metric, groups, population = null) => {
  const rule = Object.hasOwn(HITS_ONLY, metric) ? HITS_ONLY[metric] : null
  if (!rule) return groups
  const count = groups.misses.length + groups.pending.length
  const extra = rule.population ? { population: population?.jql ? population : null } : {}
  return {
    hits: groups.hits, misses: [], pending: [], leftOut: [],
    display: { hitsLabel: rule.hitsLabel, notListed: { count, text: rule.notListedText }, ...extra },
  }
}
