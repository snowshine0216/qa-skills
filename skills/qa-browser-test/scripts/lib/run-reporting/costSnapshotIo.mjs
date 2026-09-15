// I/O: read QBT events + unit sidecars and publish an idempotent cost snapshot.
import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { pathInside } from './promotedOutputResolver.mjs'
import {
  nonLlmStageMarkers,
  orchestratorUsageReportsForStages,
} from './orchestratorStageAttribution.mjs'
import {
  buildRunCostSnapshot,
  occupiedIntervalFromUnit,
  renderRunCostSnapshotMarkdown,
  runUsageForAggregate,
  usageReportFromSidecar,
} from './costSnapshot.mjs'

const CONTAINERS = Object.freeze([
  ['scenario', 'scenarios'],
  ['object', 'objects'],
])
const ORCHESTRATOR_SIDECAR_DIRS = Object.freeze([
  ['context'],
  ['test_progress', 'shards'],
  ['reviews', 'test-plan'],
  [],
])

async function listUnitIds(root) {
  try {
    return await readdir(root)
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

async function collectStandaloneRecords(runDir) {
  const root = join(runDir, 'test-data')
  const records = []
  for (const name of await listUnitIds(root)) {
    if (!name.endsWith('.usage.json')) continue
    const usage = await readJson(join(root, name), null)
    if (!usage) continue
    records.push({
      kind: 'standalone',
      unitId: name.replace(/\.usage\.json$/, ''),
      usage,
      meta: {},
    })
  }
  return records
}

function usageLabelFromFilename(name) {
  if (typeof name !== 'string' || !name.endsWith('.usage.json')) return null
  const label = name.slice(0, -'.usage.json'.length)
  if (!label || label === '.' || label === '..') return null
  if (label.includes('/') || label.includes('\\') || label.includes('\0')) return null
  return label.length <= 255 ? label : null
}

async function collectOrchestratorSidecars(runDir) {
  const found = new Map()
  for (const parts of ORCHESTRATOR_SIDECAR_DIRS) {
    const dir = parts.length === 0 ? runDir : join(runDir, ...parts)
    if (dir !== runDir && !pathInside(runDir, dir)) continue
    for (const name of await listUnitIds(dir)) {
      const label = usageLabelFromFilename(name)
      if (!label || found.has(label)) continue
      const filePath = join(dir, name)
      if (!pathInside(runDir, filePath)) continue
      const usage = await readJson(filePath, null)
      if (!usage || typeof usage !== 'object' || Array.isArray(usage)) continue
      found.set(label, { label, usage })
    }
  }
  return [...found.values()]
}

async function collectUnitRecords(runDir) {
  const records = []
  for (const [kind, container] of CONTAINERS) {
    const root = join(runDir, container)
    for (const unitId of await listUnitIds(root)) {
      const usage = await readJson(join(root, unitId, 'usage.json'), null)
      if (!usage) continue
      const meta = await readJson(join(root, unitId, 'meta.json'), {})
      records.push({ kind, unitId, usage, meta: meta && typeof meta === 'object' ? meta : {} })
    }
  }
  records.push(...await collectStandaloneRecords(runDir))
  return records
}

function reportsAndIntervals(records) {
  const usageReports = []
  const intervals = []
  for (const record of records) {
    const report = usageReportFromSidecar(record)
    if (report) usageReports.push(report)
    intervals.push(occupiedIntervalFromUnit(record))
  }
  return { usageReports, intervals }
}

async function resolveRunId(runDir) {
  const run = await readJson(join(runDir, 'run.json'), null)
  return (typeof run?.run_id === 'string' && run.run_id) ? run.run_id : basename(runDir)
}

export async function writeRunCostSnapshot(runDir) {
  const [events, records, sidecarRecords, canonical, runId] = await Promise.all([
    readEvents(runDir),
    collectUnitRecords(runDir),
    collectOrchestratorSidecars(runDir),
    readJson(join(runDir, 'run_usage.json'), null),
    resolveRunId(runDir),
  ])
  const { usageReports, intervals } = reportsAndIntervals(records)
  const report = buildRunCostSnapshot({
    runId,
    events,
    usageReports: [
      ...usageReports,
      ...orchestratorUsageReportsForStages({ sidecarRecords, childReports: usageReports }),
      ...nonLlmStageMarkers({ events }),
    ],
    runUsage: runUsageForAggregate(canonical),
    intervals,
    notApplicableKeys: canonical?.not_applicable_keys,
  })
  await writeJsonAtomic(join(runDir, 'cost_report.json'), report)
  await writeFileAtomic(join(runDir, 'cost_report.md'), renderRunCostSnapshotMarkdown(report))
  return report
}
