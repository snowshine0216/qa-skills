import { resolveRoute } from './route-policy.mjs'

const PICKER_ROUTES = [
  {
    skill: 'qa-wdio-author',
    stage: 'author',
    label: 'QA authoring · Opus high',
    description: 'WDIO analysis and authoring',
  },
  {
    skill: 'qa-wdio-fix-jobs',
    stage: 'approved-locator',
    label: 'QA locator fix',
    description: 'Approved locator and interaction changes',
  },
  {
    skill: 'automation-review',
    stage: 'judge',
    label: 'Automation judge',
    description: 'Review judgment and repair',
  },
  {
    skill: 'automation-review',
    stage: 'synth',
    label: 'Automation synthesis',
    description: 'Pattern notes and Jira preparation',
  },
  {
    skill: 'automation-review',
    stage: 'hand',
    label: 'Automation hand check',
    description: 'Browser validation with Sol fallback',
  },
  {
    skill: 'qa-test-plan',
    stage: 'merge-hard-scope',
    label: 'QA hard-scope merge · Opus medium',
    description: 'Difficult scope reconciliation and defect prose',
  },
]

export function availablePickerOptions({ catalogIds, defaultRoute }) {
  const available = new Set(catalogIds)
  const seen = new Set([defaultRoute])
  return PICKER_ROUTES.flatMap(({ skill, stage, label, description }) => {
    const model = resolveRoute({ skill, stage })
    if (!available.has(model) || seen.has(model)) return []
    seen.add(model)
    return [{ model, label, description }]
  })
}
