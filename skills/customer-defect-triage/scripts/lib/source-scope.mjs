export const EXACT_SOURCE_PROJECTS = Object.freeze(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'])
export const LIVE_SOURCE_PROJECTS = Object.freeze(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCSA', 'QAC'])

const sameValues = (values, expected) => Array.isArray(values) && values.length === expected.length &&
  values.every((value, index) => value === expected[index])

export const hasExactSourceScope = (projects) => sameValues(projects, EXACT_SOURCE_PROJECTS)

export const hasLiveSourceScope = (projects) => sameValues(projects, LIVE_SOURCE_PROJECTS)

export const hasAllowedSourceScope = (projects) => hasExactSourceScope(projects) || hasLiveSourceScope(projects)

export const requireExactSourceScope = (projects) => {
  if (!hasExactSourceScope(projects)) throw new Error('Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN')
  return EXACT_SOURCE_PROJECTS
}

const ALLOWED_SCOPE_ERROR = 'Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN or BCFR,BCED,BCDA,BCVE,BCIN,BCSA,QAC'

export const requireAllowedSourceScope = (projects) => {
  if (hasExactSourceScope(projects)) return EXACT_SOURCE_PROJECTS
  if (hasLiveSourceScope(projects)) return LIVE_SOURCE_PROJECTS
  throw new Error(ALLOWED_SCOPE_ERROR)
}
