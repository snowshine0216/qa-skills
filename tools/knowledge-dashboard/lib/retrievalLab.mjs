import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readEvalCase } from './evalReader.mjs'

export async function replayRetrieval({ evaluationRoot, run_id, case_id }) {
  if (!run_id || !case_id) throw new Error('Retrieval replay requires run_id and case_id')
  const detail = await readEvalCase({ evaluationRoot, runId: run_id, caseId: case_id })
  const digest = (await readFile(join(evaluationRoot, run_id, 'result-digest.txt'), 'utf8')).trim()
  return {
    schema_version: 1,
    replayed_offline: true,
    run_id,
    case_id,
    result_digest: digest,
    selected: detail.case.selected,
    metrics: detail.case.metrics,
    trace: detail.case.trace,
    export: {
      case_id,
      cutoff: detail.case.cutoff ?? null,
      source_snapshot_id: detail.case.source_snapshot_id ?? null,
      knowledge_snapshot_id: detail.case.knowledge_snapshot_id ?? null,
    },
  }
}
