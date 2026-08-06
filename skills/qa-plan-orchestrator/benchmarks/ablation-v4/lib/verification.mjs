import { join } from 'node:path'
import { ARM_IDS } from './contracts.mjs'
import { EXPERIMENT, FEATURE, readJson, SKILL } from './runContext.mjs'

export function verifyRecords(records) {
  const failures = []
  const byArm = new Map(records.map((record) => [record.run?.experiment?.arm_id, record]))
  for (const arm of ARM_IDS) if (!byArm.has(arm)) failures.push(`missing arm ${arm}`)
  if (byArm.size !== ARM_IDS.length) failures.push(`expected exactly ${ARM_IDS.length} arms, found ${byArm.size}`)
  const digests = new Set(records.map((record) => record.run?.experiment?.source_snapshot_sha256).filter(Boolean))
  if (digests.size !== 1) failures.push(`expected one source snapshot digest, found ${digests.size}`)
  const dynamicCalls = byArm.get('dynamic-lt5')?.run?.experiment?.subagent_calls_used
  if (Number(dynamicCalls) > 4) failures.push(`dynamic-lt5 used ${dynamicCalls} subagent calls; maximum is 4`)
  const templateCalls = byArm.get('template-only')?.run?.experiment?.subagent_calls_used
  if (Number(templateCalls) > 1) failures.push(`template-only used ${templateCalls} subagent calls; maximum is 1`)
  for (const [arm, record] of byArm) {
    if (record.report?.completeness?.verdict !== 'pass') failures.push(`${arm} trace completeness is not pass`)
    if (record.score?.score_status !== 'unscored') failures.push(`${arm} must remain unscored before adjudication`)
  }
  return { ok: failures.length === 0, failures, source_snapshot_sha256: digests.size === 1 ? [...digests][0] : null, arms: [...byArm.keys()].sort() }
}

export async function verifyExperiment({ mainRoot, trialId = 'smoke-1' }) {
  const manifest = await readJson(join(mainRoot, 'output', SKILL, FEATURE, 'experiments', EXPERIMENT, trialId, 'experiment_manifest.json'))
  const records = await Promise.all(ARM_IDS.map(async (arm) => {
    const runDir = manifest.runs[arm]
    return {
      run: await readJson(join(runDir, 'run.json')),
      score: await readJson(join(runDir, 'ablation_score.json')),
      report: await readJson(join(runDir, 'run_report.json')),
    }
  }))
  return verifyRecords(records)
}
