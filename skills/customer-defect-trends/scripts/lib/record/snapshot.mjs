import { normalizeRecord } from './schema.mjs'
import { isYes, optionValue, projectKey, statusCategoryKey, versionName } from '../source/fields.mjs'

export function snapshotFromIssue(issue, options = {}) {
  const fields = issue?.fields ?? {}
  const required = options.config?.requiredFields ?? {}
  const existing = options.existing ?? null
  return normalizeRecord({
    key: issue?.key,
    project: projectKey(fields),
    defectRelease: versionName(fields[required.release?.fieldId]),
    reportBuild: typeof fields[required.reportBuild?.fieldId] === 'string'
      ? fields[required.reportBuild.fieldId]
      : '',
    escalated: isYes(fields[required.executiveEscalation?.fieldId]),
    regression: isYes(fields[required.regression?.fieldId]),
    issueCategory: optionValue(fields[required.issueCategory?.fieldId]),
    deliverySurface: existing?.deliverySurface ?? [],
    capability: existing?.capability ?? [],
    rcaClass: existing?.rcaClass ?? null,
    rcaGist: existing?.rcaGist ?? null,
    created: fields.created,
    firstToDoneAt: existing?.firstToDoneAt ?? options.firstToDoneAt ?? null,
    statusCategory: statusCategoryKey(fields),
    overlay: existing?.overlay,
  })
}
