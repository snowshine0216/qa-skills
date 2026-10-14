import { resolve } from 'node:path'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { retainPendingArtifacts, publishReportArtifacts, loadReportAuthoredFiles } from '../../../../../lib/q4-workflow/reporting/shared/artifact-files.mjs'
export { readInput } from '../../../../weekly-alignment/scripts/lib/cli/io.mjs'

export function cliDependencies(options) {
  const store = createEvidenceStore(options.fixtureRoot ? { fixtureRoot: options.fixtureRoot } : {})
  const artifactRoot = options.fixtureRoot ? assertNoLinks(resolve(options.fixtureRoot, 'authoring')) :
    resolveAuthoritativeOutputPath(resolveMainRepoRoot(), 'q4-workflow-evidence', '2026-q4', 'runs', 'monthly-scorecard')
  return { store, artifactRoot, evidenceReader: createEvidenceReader({ root: options.fixtureRoot ?? resolveAuthoritativeOutputPath(resolveMainRepoRoot()) }) }
}
export const retainPendingManifest = (result, artifactRoot) => retainPendingArtifacts(result, artifactRoot, 'monthly')
export const publishArtifacts = (result, artifactRoot) => publishReportArtifacts(result, artifactRoot, 'monthly')
export const loadAuthoredFiles = (authored, artifactRoot) => loadReportAuthoredFiles(authored, artifactRoot, 'monthly')
