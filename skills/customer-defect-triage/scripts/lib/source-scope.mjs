export const EXACT_SOURCE_PROJECTS = Object.freeze(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'])

const sameValues = (values) => Array.isArray(values) && values.length === EXACT_SOURCE_PROJECTS.length &&
  values.every((value, index) => value === EXACT_SOURCE_PROJECTS[index])

export const hasExactSourceScope = (projects) => sameValues(projects)

export const requireExactSourceScope = (projects) => {
  if (!sameValues(projects)) throw new Error('Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN')
  return EXACT_SOURCE_PROJECTS
}
