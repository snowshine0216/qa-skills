import { lstat, readFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'

function runRelativePath(runDir, sourcePath) {
  const root = resolve(runDir)
  const absolute = isAbsolute(sourcePath) ? resolve(sourcePath) : resolve(root, sourcePath)
  const rel = relative(root, absolute)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null
  return rel.split(sep).join('/')
}

const exactFamilyPaths = ({ featureId, family }) => ({
  jira: [
    `phase1_jira_output.md`, `context/jira_issue_${featureId}.md`,
    `context/jira_related_issues_${featureId}.md`, `context/phase1_key_inventory_${featureId}.json`,
    `context/supporting_issue_summary_${featureId}.md`, `context/supporting_issue_relation_map_${featureId}.md`,
  ],
  confluence: [`phase1_confluence_output.md`, `context/confluence_design_${featureId}.md`, `context/design_contracts_${featureId}.md`],
  github: [
    `phase1_github_output.md`, `context/github_diff_${featureId}.md`,
    `context/github_traceability_${featureId}.md`, `context/github_raw_diff_${featureId}/index.md`,
  ],
  figma: [`phase1_figma_output.md`, `context/figma_metadata_${featureId}.md`],
}[family] ?? [])

function indexedFiles(indexBytes) {
  return new Set(String(indexBytes).split('\n').flatMap((line) => {
    if (!line.trim().startsWith('|')) return []
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
    const file = cells[2]
    return !file || file === 'file' || /^-+$/.test(file) ? [] : [file]
  }))
}

async function isIndexedGithubPart({ runDir, featureId, rel }) {
  const prefix = `context/github_raw_diff_${featureId}/`
  if (!rel.startsWith(prefix) || rel === `${prefix}index.md`) return false
  const bytes = await readFile(resolve(runDir, `${prefix}index.md`), 'utf8').catch(() => '')
  return indexedFiles(bytes).has(rel.slice(prefix.length))
}

async function isRegularFile(runDir, rel) {
  const stat = await lstat(resolve(runDir, rel)).catch(() => null)
  return Boolean(stat?.isFile())
}

function isSelectedSupportingIssueSummary(rel, featureId) {
  const escaped = String(featureId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^context/supporting_issue_summary_[A-Za-z0-9-]+_${escaped}\\.md$`).test(rel)
}

export async function allowedPhase1SourcePath({ runDir, featureId, family, sourcePath }) {
  const rel = runRelativePath(runDir, sourcePath)
  if (!rel) return false
  if (!(await isRegularFile(runDir, rel))) return false
  if (family === 'jira' && isSelectedSupportingIssueSummary(rel, featureId)) return true
  if (exactFamilyPaths({ featureId, family }).includes(rel)) return true
  if (family === 'github') return isIndexedGithubPart({ runDir, featureId, rel })
  return false
}

export function confinedSourcePath(runDir, sourcePath) {
  const rel = runRelativePath(runDir, sourcePath)
  if (!rel) throw new Error(`SPINE_SOURCE_PATH_INVALID: ${sourcePath}`)
  return { relativePath: rel, absolutePath: resolve(runDir, rel) }
}
