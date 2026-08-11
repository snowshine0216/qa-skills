import { access } from 'node:fs/promises'
import { join } from 'node:path'

const sourceStems = Object.freeze([
  'confluence_design',
  'design_contracts',
  'jira_issue',
  'jira_related_issues',
])

const existingPath = async path => access(path)
  .then(() => path)
  .catch(error => {
    if (error?.code === 'ENOENT') return null
    throw error
  })

export async function existingPhase5aSourcePaths(featureId, runDir) {
  const contextDir = join(runDir, 'context')
  const candidates = sourceStems.map(stem => join(contextDir, `${stem}_${featureId}.md`))
  return (await Promise.all(candidates.map(existingPath))).filter(Boolean)
}
