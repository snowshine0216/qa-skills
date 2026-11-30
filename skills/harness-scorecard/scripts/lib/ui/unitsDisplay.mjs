// Which units a "Show the N behind this" panel lists (SPEC-unit-details §2.2). Pure data plus one
// pure shaper. Most rates list every unit; a hits-only rate lists its hits under its own label and
// counts the rest in one line, because only the hits need a person's attention.
// A rate with a population line (customer escapes) also shows that population as a Jira filter.
const HITS_ONLY = Object.freeze({
  'verify.fallback': { hitsLabel: 'Handed to a person (block)', notListedText: 'decided by the AI (pass or fail), not listed' },
  'verify.not-testable': { hitsLabel: 'Not AI-testable', notListedText: "in the AI's scope (pass, fail or block), not listed" },
  'escape.rate': { hitsLabel: 'Customer escapes', notListedText: 'defects with no customer escape, not listed', population: true },
})

// Group names of a metric whose units are not hits and misses (Feature delivery, SPEC-feature-delivery §5):
// a measured span or a feature that looped back. The panel shows them in place of its defaults.
const MEASURED = Object.freeze({ hits: 'Measured' })
const GROUP_LABELS = Object.freeze({
  'delivery.lead-time': MEASURED, 'delivery.stage-time.dev': MEASURED, 'delivery.stage-time.wait': MEASURED, 'delivery.stage-time.validation': MEASURED,
  'delivery.loop-backs': Object.freeze({ hits: 'Looped back', misses: 'No loop-back' }),
  'rework.count': Object.freeze({ hits: 'Rework (resolved Done)', pending: 'Unresolved' }),
  'regression.during-test': Object.freeze({ hits: 'Regression = Yes', misses: 'Regression set, not Yes' }),
  // T4: rework time and fixer per Done defect; wasted per MOSS PR.
  'rework.time': Object.freeze({ hits: 'Measured', pending: 'Unresolved' }),
  'rework.by-fixer': Object.freeze({ hits: 'Resolved Done (who fixed it is in the Why)', pending: 'Unresolved' }),
  'moss.wasted': Object.freeze({ hits: 'Wasted: defect not resolved Done', misses: 'Used: defect resolved Done', pending: 'Defect unresolved' }),
  // T5: closed MOSS PRs by close reason.
  'moss.close-reason': Object.freeze({ hits: 'Settled (the reason is in the Why)', pending: 'Asked in Needs your input' }),
  // T6: attributed units carry their method (causation / jira); a not-mapped one its reason.
  'regression.after-delivery': Object.freeze({ hits: 'With a regression after delivery', misses: 'Delivered, no attributed regression', pending: 'Not delivered yet' }),
  'customer.by-feature': Object.freeze({ hits: 'Mapped to a feature (the method is in the Why)', misses: 'Not mapped (the reason is in the Why)' }),
  // T7: sampled attributions by the owner's answer; can't tell is left out.
  'attribution.checked': Object.freeze({ hits: 'You answered right', misses: 'You answered wrong', pending: 'Asked in Needs your input' }),
})
const labelled = (metric, groups) => (Object.hasOwn(GROUP_LABELS, metric) ? { ...groups, labels: GROUP_LABELS[metric] } : groups)

// groups: { hits, misses, pending, leftOut } as /api/rows lists them; population: { jql, note } or
// null → the body to send.
export const shapeGroups = (metric, groups, population = null) => {
  const rule = Object.hasOwn(HITS_ONLY, metric) ? HITS_ONLY[metric] : null
  if (!rule) return labelled(metric, groups)
  const count = groups.misses.length + groups.pending.length
  const extra = rule.population ? { population: population?.jql ? population : null } : {}
  return {
    hits: groups.hits, misses: [], pending: [], leftOut: [],
    display: { hitsLabel: rule.hitsLabel, notListed: { count, text: rule.notListedText }, ...extra },
  }
}
