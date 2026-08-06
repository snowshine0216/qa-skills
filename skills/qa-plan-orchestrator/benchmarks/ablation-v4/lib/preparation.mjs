import { access, copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { runDirFor } from '../../../../../lib/run-trace/layout.mjs'
import { ARM_IDS } from './contracts.mjs'
import { buildSourceSnapshot, validateSnapshot } from './sourceSnapshot.mjs'
import {
  CANDIDATE_PATH, EXPERIMENT, FEATURE, SKILL, TEMPLATE_PATH, armRunId, closeStage, experimentMetadata, initialRun,
  openStage, refreshReport, traceFile, traceGate, traceStep, writeJson,
} from './runContext.mjs'

async function pathExists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function bindFrozenSources(runDir, experimentDir) {
  await cp(join(experimentDir, 'sources'), join(runDir, 'sources'), { recursive: true })
  await copyFile(join(experimentDir, 'source_snapshot.json'), join(runDir, 'source_snapshot.json'))
  await copyFile(TEMPLATE_PATH, join(runDir, 'qa-plan-template.md'))
}

async function initializeControlRun({ mainRoot, experimentDir, snapshot, trialId, sourceRunDir }) {
  const runDir = runDirFor(mainRoot, 'qa-plan-orchestrator', FEATURE, armRunId('control', trialId))
  await mkdir(dirname(runDir), { recursive: true })
  if (await pathExists(runDir)) throw new Error(`trial already exists: ${trialId}`)
  await cp(sourceRunDir, runDir, { recursive: true, errorOnExist: true, force: false })
  const tracePath = join(runDir, 'trace.jsonl')
  const importedTrace = await readFile(tracePath, 'utf8')
  await writeFile(tracePath, importedTrace.split(sourceRunDir).join(runDir), 'utf8')
  await bindFrozenSources(runDir, experimentDir)
  const archivedRun = JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'))
  const reportPath = join(runDir, 'run_report.json')
  const archivedReport = JSON.parse(await readFile(reportPath, 'utf8'))
  const calls = Number(archivedReport.metrics?.llm_calls_total?.value) || 0
  const experiment = { ...experimentMetadata('control', trialId, snapshot.sha256), subagent_calls_used: calls }
  await writeJson(join(runDir, 'run.json'), {
    ...archivedRun,
    flags: [...new Set([...(archivedRun.flags ?? []), '--ablation-v4'])],
    experiment,
    control_baseline: { source_run_dir: sourceRunDir, trace_imported: true, cost_imported: true },
  })
  await writeJson(reportPath, {
    ...archivedReport,
    run: { ...archivedReport.run, provenance: { ...archivedReport.run?.provenance, experiment } },
  })
  return runDir
}

async function initializeRun({ mainRoot, experimentDir, snapshot, arm, trialId }) {
  const runDir = runDirFor(mainRoot, SKILL, FEATURE, armRunId(arm, trialId))
  await mkdir(dirname(runDir), { recursive: true })
  if (await pathExists(runDir)) throw new Error(`trial already exists: ${trialId}`)
  await mkdir(runDir)
  await bindFrozenSources(runDir, experimentDir)
  await writeJson(join(runDir, 'run.json'), initialRun(arm, trialId, snapshot.sha256))
  await writeJson(join(runDir, 'task.json'), { current_phase: 'experiment_prepare', dynamic_state: { calls: [], validation: null, review: null, max_calls: 4 } })
  await openStage(runDir, 'experiment_prepare', 'freeze shared evidence outside arm workflow')
  await traceFile(runDir, 'experiment_prepare', 'in', join(runDir, 'source_snapshot.json'))
  for (const file of snapshot.files) await traceFile(runDir, 'experiment_prepare', 'in', join(runDir, 'sources', file.path))
  await traceGate(runDir, 'experiment_prepare', 'six_source_families', 'pass')
  await traceStep(runDir, 'experiment_prepare', 'source_snapshot_bound', 'ok', snapshot.sha256)
  await closeStage(runDir, 'experiment_prepare', 'shared evidence ready')
  refreshReport(runDir)
  return runDir
}

export async function prepareExperiment({ mainRoot, sourceRunDir, trialId = 'smoke-1' }) {
  const experimentDir = join(mainRoot, 'output', SKILL, FEATURE, 'experiments', EXPERIMENT, trialId)
  if (await pathExists(experimentDir)) throw new Error(`trial already exists: ${trialId}`)
  await mkdir(experimentDir, { recursive: true })
  const snapshot = await buildSourceSnapshot({ sourceRunDir, outputDir: experimentDir, featureId: FEATURE })
  await validateSnapshot(snapshot, experimentDir)
  await copyFile(CANDIDATE_PATH, join(experimentDir, 'golden_obligations.candidate.json'))
  const runs = {
    control: await initializeControlRun({ mainRoot, experimentDir, snapshot, trialId, sourceRunDir }),
  }
  for (const arm of ARM_IDS.filter((id) => id !== 'control')) {
    runs[arm] = await initializeRun({ mainRoot, experimentDir, snapshot, arm, trialId })
  }
  const manifest = { experiment_id: EXPERIMENT, trial_id: trialId, source_snapshot_sha256: snapshot.sha256, source_run_dir: sourceRunDir, runs }
  await writeJson(join(experimentDir, 'experiment_manifest.json'), manifest)
  return manifest
}
