import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { retainPendingArtifacts, publishReportArtifacts, loadReportAuthoredFiles } from '../../../../../lib/q4-workflow/reporting/shared/artifact-files.mjs'

export async function readInput(path) {
  const bytes = await readFile(path, 'utf8')
  try { return JSON.parse(bytes) }
  catch { throw new Error('INVALID_INPUT_JSON') }
}
export function cliDependencies(options) {
  const store = createEvidenceStore(options.fixtureRoot ? { fixtureRoot: options.fixtureRoot } : {})
  const artifactRoot = options.fixtureRoot ? assertNoLinks(resolve(options.fixtureRoot, 'authoring')) :
    resolveAuthoritativeOutputPath(resolveMainRepoRoot(), 'q4-workflow-evidence', '2026-q4', 'runs', 'weekly-alignment')
  const evidenceRoot = options.fixtureRoot ?? resolveAuthoritativeOutputPath(resolveMainRepoRoot())
  return { store, artifactRoot, evidenceReader: createEvidenceReader({ root: evidenceRoot }) }
}
export const retainPendingManifest = (result, artifactRoot) => retainPendingArtifacts(result, artifactRoot, 'weekly')
export const publishArtifacts = (result, artifactRoot) => publishReportArtifacts(result, artifactRoot, 'weekly')
export async function loadAuthoredFiles(authored, artifactRoot) {
  if (!authored) return authored
  return loadReportAuthoredFiles(authored, artifactRoot, 'weekly')
}
