#!/usr/bin/env node
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveParityMapDir } from '../../scripts/lib/capability/parityMapStore.mjs'
import { buildClarificationPacket } from '../../scripts/lib/clarification/packet.mjs'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { digestShardDir, diffDigests } from './lib/digest.mjs'
import { evaluateRecallCampaign } from './lib/recallEvaluate.mjs'
import { buildRecallGates, renderGateTable, renderReportMarkdown } from './lib/recallReport.mjs'

const BENCHMARK_DIR = dirname(fileURLToPath(import.meta.url))
const CAMPAIGN_ROOT = join(BENCHMARK_DIR, 'campaigns', 'recall-v1')
const REPORTS_DIR = join(CAMPAIGN_ROOT, 'reports')
const COMMITTED_PARITY_MAP_DIR = resolveParityMapDir({})

function buildDigestCheck(before, after) {
  const changes = diffDigests(before, after)
  return changes.length === 0
    ? { ok: true, detail: `${before.length} shard(s), byte-identical before/after` }
    : { ok: false, detail: `CHANGED: ${JSON.stringify(changes)}` }
}

async function main() {
  const before = await digestShardDir(COMMITTED_PARITY_MAP_DIR)
  let result
  try {
    result = await evaluateRecallCampaign(CAMPAIGN_ROOT, { buildClarificationPacket })
  } catch (error) {
    result = {
      training: {},
      canary: { scored: false },
      contaminationCount: 1,
      validationErrors: [String(error.message || error)],
    }
    console.error(error)
  }
  const after = await digestShardDir(COMMITTED_PARITY_MAP_DIR)
  const digestCheck = buildDigestCheck(before, after)
  const gates = buildRecallGates(result)
  const passed = (result.validationErrors || []).length === 0
    && gates.every((row) => row.ok)
    && digestCheck.ok
  console.log('')
  console.log(renderGateTable(gates))
  console.log('')
  console.log(`canary: ${result.canary?.scored === false ? 'unscored' : 'scored'}`)
  console.log(`contamination: ${result.contaminationCount ?? 'n/a'}`)
  if (result.validationErrors?.length) {
    console.error('CAMPAIGN INVALID')
    for (const err of result.validationErrors) console.error(`  - ${err}`)
  }
  console.log(`committed parity-map shard dir: ${digestCheck.ok ? 'PASS' : 'FAIL'} — ${digestCheck.detail}`)
  await mkdir(REPORTS_DIR, { recursive: true })
  await writeJsonAtomic(join(REPORTS_DIR, 'report.json'), {
    generated_at: new Date().toISOString(),
    passed,
    gates,
    result,
    digestCheck,
  })
  await writeFileAtomic(join(REPORTS_DIR, 'report.md'), renderReportMarkdown(result, gates))
  console.log(passed ? 'ALL GATES PASSED' : 'GATE FAILURE -- inspect the named evidence above')
  console.log(`reports written to ${REPORTS_DIR}`)
  process.exitCode = passed ? 0 : 1
}

await main()
