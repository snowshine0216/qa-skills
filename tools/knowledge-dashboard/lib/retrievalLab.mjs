import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readEvalCase } from './evalReader.mjs'

export async function replayRetrieval({ repoRoot, run_id, case_id }) {
  if (!run_id || !case_id) throw new Error('Retrieval replay requires run_id and case_id')
  const detail = await readEvalCase({ repoRoot, runId: run_id, caseId: case_id })
  const directory = run_id.split('/').at(-1)
  const digest = (await readFile(join(repoRoot, 'output', 'verification', 'confluence-corpus', 's6', directory, 'result-digest.txt'), 'utf8')).trim()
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
