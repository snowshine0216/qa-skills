import biPolicy from '../../../config/bi-intake.json' with { type: 'json' }
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { affectedCustomersText } from '../view/presentation.mjs'

export const isOpenCustomerScope = ({ project, issueType, affectedCustomers, status, movedOutOfScope, scopeAssessment }) => {
  const key = project?.key ?? project
  const types = key === 'BI' ? biPolicy.issueTypes : ['Defect']
  return [...LIVE_SOURCE_PROJECTS, 'BI'].includes(key) && !movedOutOfScope
    && status?.statusCategory?.key !== 'done'
    && (!scopeAssessment || scopeAssessment.verdict === 'in-scope')
    && types.includes(issueType)
    && Boolean(affectedCustomersText(affectedCustomers)?.trim())
}
