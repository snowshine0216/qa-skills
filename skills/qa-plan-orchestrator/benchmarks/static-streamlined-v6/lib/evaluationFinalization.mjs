import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { conservativeSemanticJoin, extractReferenceRows } from './semanticEvaluation.mjs'
import {
  closeStage, now, openStage, readJson, sha256, traceFile, traceGate, traceStep, writeJson,
} from './runContext.mjs'

export async function finalizeSemanticComparison(runDir, task) {
  const [left, right, control] = await Promise.all([
    readJson(join(runDir, 'semantic-1.output.json')),
    readJson(join(runDir, 'semantic-2.output.json')),
    readFile(join(runDir, 'semantic-reference-v4-control.md'), 'utf8'),
  ])
  const result = conservativeSemanticJoin(left.verdicts, right.verdicts, extractReferenceRows(control))
  const comparison = { semantic_comparison_schema_version: 1, ...result }
  await writeJson(join(runDir, 'semantic_comparison.json'), comparison)
  await writeJson(join(runDir, 'semantic_comparison_receipt.json'), {
    semantic_comparison_receipt_schema_version: 1,
    evaluator_1_output_sha256: sha256(await readFile(join(runDir, 'semantic-1.output.json'))),
    evaluator_2_output_sha256: sha256(await readFile(join(runDir, 'semantic-2.output.json'))),
    reference_sha256: sha256(control),
    comparison_sha256: sha256(await readFile(join(runDir, 'semantic_comparison.json'))),
  })
  if (result.adjudication_required) {
    await writeJson(join(runDir, 'semantic_adjudication_required.json'), {
      semantic_adjudication_schema_version: 1, evaluator_1: left.verdicts, evaluator_2: right.verdicts,
    })
  }
  await openStage(runDir, 'experiment_finalize', 'join blind evaluations and close benchmark-only trial')
  await traceFile(runDir, 'experiment_finalize', 'out', join(runDir, 'semantic_comparison.json'))
  await traceFile(runDir, 'experiment_finalize', 'out', join(runDir, 'semantic_comparison_receipt.json'))
  await traceGate(runDir, 'experiment_finalize', 'semantic_agreement', result.adjudication_required ? 'fail' : 'pass', result.adjudication_required ? ['evaluator agreement below 80%'] : [])
  await traceStep(runDir, 'experiment_finalize', 'publish_authorization', 'ok', 'not_requested_benchmark')
  await closeStage(runDir, 'experiment_finalize', 'dry-run finalization complete; no publish or notification')
  const run = await readJson(join(runDir, 'run.json'))
  await writeJson(join(runDir, 'run.json'), { ...run, finalized_at: now(), publish_authorization: 'not_requested_benchmark' })
  await writeJson(join(runDir, 'task.json'), { ...task, current_phase: 'experiment_finalize' })
}
