// skills/qa-browser-test/scripts/lib/run-reporting/reportEnrichment.mjs
// The final_report stage's ONE enrichment read between loadCoverageStatus and the prompt
// build (S5.2, stageWiring): the immutable snapshots the summarizer cites plus the Test
// objects table it copies verbatim. One call so runFinalReport — exactly 50 lines and not
// grandfathered by the size ratchet — does not gain a line.
//
// The objects read on THIS path is FAIL-OPEN (`.catch(() => null)`), the same degrade
// finalReportSnapshots.mjs applies to its own objects snapshot (CI-3): Stage 8 gains no new
// fail-closed path, and a corrupt objects store yields a table without aggregate identity
// rather than a failed report. The repro path (testObjectsTableIo.readReportContext) keeps
// its fail-closed read.
import { runtimeSecrets } from '../execution-findings/redaction.mjs'
import { collectExecutionFindingReport } from './executionFindingReports.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { materializeFinalReportSnapshots } from './finalReportSnapshots.mjs'
import { loadTestObjectsTable } from './testObjectsTableIo.mjs'

// The table covers the units the report renders: every non-out_of_scope tally entry.
const renderedUnitIds = (tally) => (tally?.allScenarioResults ?? [])
  .filter((r) => r?.status !== 'out_of_scope')
  .map((r) => r.scenario_id)

export async function collectReportEnrichment({ runDir, coverageManifest, tally }) {
  const objects = await readObjectsManifest(runDir).catch(() => null)
  const [snapshots, testObjectsTable] = await Promise.all([
    materializeFinalReportSnapshots(runDir),
    loadTestObjectsTable({ runDir, coverageManifest, unitIds: renderedUnitIds(tally), objects }),
  ])
  return { snapshots, testObjectsTable, executionFindings: collectExecutionFindingReport(runDir), reportSecrets: runtimeSecrets({ runDir }) }
}
