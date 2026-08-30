import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { evaluateRuntimeSetup } from '../context/contextRuntimeSetupContract.mjs'
import { buildRuntimeSetupMarkdown } from './runtimeSetupReport.mjs'

const PHASE1_READ_NOTE = 'phase1 confluence read succeeded'

export function confluenceEntryAfterPhase1Read(entry) {
  if (entry?.source_family !== 'confluence') return entry
  return {
    ...entry,
    status: 'pass',
    route_approved: true,
    blockers: '—',
    auth_validation: PHASE1_READ_NOTE,
  }
}

export function reconcileRuntimeSetupDocument(document) {
  if (!document || !Array.isArray(document.setup_entries)) return document
  const setupEntries = document.setup_entries.map(confluenceEntryAfterPhase1Read)
  const evaluation = evaluateRuntimeSetup({
    requestedSourceFamilies: setupEntries.map((entry) => entry.source_family),
    setupEntries,
  })
  return {
    ...document,
    setup_entries: setupEntries,
    ok: evaluation.ok,
    failures: evaluation.failures,
    has_supporting_artifacts: evaluation.hasSupportingArtifacts,
  }
}

async function readNonEmpty(path) {
  try {
    const body = await readFile(path, 'utf8')
    return body.trim() ? body : null
  } catch {
    return null
  }
}

async function writeReconciledArtifacts(contextDir, featureId, document) {
  await writeFile(
    join(contextDir, `runtime_setup_${featureId}.json`),
    `${JSON.stringify(document, null, 2)}\n`,
    'utf8',
  )
  const requestedSources = document.setup_entries.map((entry) => entry.source_family)
  await writeFile(
    join(contextDir, `runtime_setup_${featureId}.md`),
    buildRuntimeSetupMarkdown(
      featureId,
      requestedSources,
      document.setup_entries,
      document.has_supporting_artifacts,
      document.failures,
    ),
    'utf8',
  )
}

export async function reconcileRuntimeSetupFromEvidence({ featureId, runDir }) {
  const contextDir = join(runDir, 'context')
  const evidence = await readNonEmpty(join(contextDir, `confluence_design_${featureId}.md`))
  if (!evidence) return null
  const raw = await readNonEmpty(join(contextDir, `runtime_setup_${featureId}.json`))
  if (!raw) return null
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const updated = reconcileRuntimeSetupDocument(parsed)
  await writeReconciledArtifacts(contextDir, featureId, updated)
  return updated
}
