import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { detectArtifactMetadata } from './artifactMetadataRules.mjs'
import { parseTraceRecords, traceLineageFor } from './artifactTraceProjection.mjs'
import { projectSiblingLineage } from './artifactSiblingLineage.mjs'

export async function writeArtifactLookup(featureId, runDir) {
  const contextDir = join(runDir, 'context')
  const lookupPath = join(contextDir, `artifact_lookup_${featureId}.md`)
  const task = await readJson(join(runDir, 'task.json'), {})
  const paths = await materialArtifactPaths(runDir, contextDir, featureId)
  if (paths.length === 0) throw new Error('Artifact lookup requires at least one context artifact.')

  const records = parseTraceRecords(await readFile(join(runDir, 'trace.jsonl'), 'utf8').catch(() => ''))
  const manifest = await readJson(join(contextDir, `sibling_plans_${featureId}`, '_fetch.json'), null)
  const sibling = projectSiblingLineage(manifest, paths)
  if (sibling.failures.length > 0) throw new Error(sibling.failures.join('; '))

  const rows = paths.map((filePath, index) => buildRow({
    index: index + 1,
    filePath,
    task,
    trace: traceLineageFor(filePath, records, runDir),
    siblingProvenance: sibling.byPath.get(filePath),
  }))
  const missing = collectMissingRequiredArtifacts(rows, task)
  if (missing.length > 0) throw new Error(`Artifact lookup is missing required request artifacts: ${missing.join(', ')}`)

  await writeFile(lookupPath, renderLookup(featureId, rows), 'utf8')
  return lookupPath
}

const LOOKUP_REFRESH_PHASES = new Set(['phase2_5', 'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6', 'phase7'])

export async function refreshArtifactLookupAfterPhase(phaseId, featureId, runDir) {
  if (!LOOKUP_REFRESH_PHASES.has(phaseId)) return false
  await writeArtifactLookup(featureId, runDir)
  return true
}

function buildRow({ index, filePath, task, trace, siblingProvenance }) {
  const metadata = detectArtifactMetadata(filePath, task)
  return {
    index,
    filePath,
    ...metadata,
    ...trace,
    provenance: siblingProvenance ? `${trace.provenance}; ${siblingProvenance}` : trace.provenance,
  }
}

async function materialArtifactPaths(runDir, contextDir, featureId) {
  const context = (await walkFiles(contextDir, 'context'))
    .filter((name) => !name.startsWith(`context/artifact_lookup_${featureId}`))
    .filter((name) => !name.startsWith(`context/runtime_setup_${featureId}`))
  const drafts = (await safeReadDir(join(runDir, 'drafts')))
    .filter((name) => /^qa_plan_phase\w+_r\d+(?:_reconciled)?\.md$/.test(name))
    .map((name) => `drafts/${name}`)
  const root = (await safeReadDir(runDir)).filter((name) => (
    /^coverage_preservation_audit_phase\w+_r\d+\.json$/.test(name)
    || /^phase1_.+_output\.md$/.test(name)
    || name === 'qa_plan_final.xmind'
  ))
  return [...context, ...drafts, ...root].sort()
}

async function walkFiles(dir, prefix) {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    const nested = await Promise.all(entries.map((entry) => {
      const relative = `${prefix}/${entry.name}`
      return entry.isDirectory() ? walkFiles(join(dir, entry.name), relative) : [relative]
    }))
    return nested.flat()
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

function requestRequirement(row) {
  if (row.requirementIds === '—') return '—'
  return `${row.requirementIds} (${row.phaseRequiredBy}; satisfies request: ${row.satisfiesUserRequest})`
}

function renderLookup(featureId, rows) {
  const body = rows.map((row) => `| ${row.index} | \`${row.artifactKey}\` | \`${row.filePath}\` | ${row.artifactKind} | ${row.sourceFamily} | ${row.producedBy} | ${row.consumedBy} | ${row.declaredStatus} | ${row.phaseRequiredBy} | ${requestRequirement(row)} | ${row.provenance} |`).join('\n')
  return `# Artifact Lookup — ${featureId}

Producer and consumer claims below come only from append-only trace I/O. \`untraced\` means the file exists but no matching material I/O record supports a phase claim. “Required by policy” remains separate from actual consumption.

| # | Artifact Key | File Path | Artifact Kind | Source Family | Produced By | Consumed By | Declared Status | Required By Policy | Request Requirement | Provenance |
|---|---|---|---|---|---|---|---|---|---|---|
${body}
`
}

async function safeReadDir(dir) {
  try { return await readdir(dir) } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

function collectMissingRequiredArtifacts(rows, task = {}) {
  const rowPaths = new Set(rows.map((row) => row.filePath))
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : []
  const requiredPhases = new Set(['phase0', 'phase1', 'phase2'])
  return requirements
    .filter((requirement) => requiredPhases.has(String(requirement.required_phase || '').trim().toLowerCase()))
    .flatMap((requirement) => Array.isArray(requirement.required_artifacts) ? requirement.required_artifacts : [])
    .map((path) => String(path || '').trim())
    .filter(Boolean)
    .filter((path) => !path.startsWith('context/runtime_setup_'))
    .filter((path) => !rowPaths.has(path))
}
