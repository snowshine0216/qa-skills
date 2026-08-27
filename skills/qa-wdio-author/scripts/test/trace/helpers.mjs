import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { foldLlmRecords } from '../../../../../lib/run-trace/llm.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { beginStage } from '../../lib/pipeline/stageLifecycle.mjs'

export const CHECKOUT = join(
  dirname(fileURLToPath(import.meta.url)),
  '../analyze/fixtures/sql-view-checkout',
)

export function traceOf(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
}

export function llmOf(runDir) {
  return traceOf(runDir).filter((record) => record.kind === 'llm')
}

export function foldedLlmOf(runDir) {
  return foldLlmRecords(llmOf(runDir))
}

export function makeTempRun(prefix) {
  const runDir = mkdtempSync(join(tmpdir(), prefix))
  mkdirSync(join(runDir, 'ledger'), { recursive: true })
  mkdirSync(join(runDir, 'work'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  return runDir
}

export function analyzeTask(runId, feature = 'FEAT-SYN') {
  return {
    ...defaultTask(feature, {}, { runId }),
    qa_plan: '/tmp/qa_plan_final.md',
  }
}

export async function openStage(runDir, { runId, stage, feature = 'FEAT-SYN' }) {
  return beginStage({
    runDir,
    runId,
    stage,
    task: analyzeTask(runId, feature),
  })
}
