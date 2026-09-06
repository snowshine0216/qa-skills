const STANDARD_RECORD_FIELDS = Object.freeze([
  'key',
  'project',
  'created',
  'resolutiondate',
  'status',
])

export function recordSearchFields(config) {
  const required = config?.requiredFields ?? {}
  return [
    ...STANDARD_RECORD_FIELDS,
    required.release?.fieldId,
    required.executiveEscalation?.fieldId,
    required.regression?.fieldId,
    required.issueCategory?.fieldId,
    required.reportBuild?.fieldId,
  ]
}

export function indexSearchFields(config) {
  return [
    config?.requiredFields?.affectedCustomers?.fieldId,
    config?.indexFields?.serviceNowCase?.fieldId,
  ]
}

export function populationSearchFields(config) {
  return [...new Set([...recordSearchFields(config), ...indexSearchFields(config), 'summary'])]
}

export const optionValue = (field) => (typeof field?.value === 'string' ? field.value : null)

export const versionName = (field) => (typeof field?.name === 'string' ? field.name : '')

export const isYes = (field) => optionValue(field) === 'Yes'

export function statusCategoryKey(fields) {
  const key = fields?.status?.statusCategory?.key
  return typeof key === 'string' ? key : null
}

export function projectKey(fields) {
  const key = fields?.project?.key
  return typeof key === 'string' ? key : ''
}
