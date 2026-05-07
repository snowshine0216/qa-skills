// Appends a 'nonllm' sentinel event to cost_events.jsonl so the cost-tracker
// reports tokens_source: 'n/a' instead of 'not_reported' for orchestration phases
// that are not LLM-driven (phase 0, 2, 7).
import { appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export async function recordNonLlmUsage(stage, attempt, runDir) {
  const event = {
    kind: 'nonllm',
    stage,
    attempt: Number(attempt) || 1,
    timestamp: new Date().toISOString(),
  }
  await mkdir(runDir, { recursive: true })
  await appendFile(join(runDir, 'cost_events.jsonl'), JSON.stringify(event) + '\n', 'utf8')
}
