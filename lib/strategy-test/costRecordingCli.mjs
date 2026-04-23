import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { aggregateEvents, buildEndEvent, buildStartEvent } from '../cost-tracker/index.mjs'
import { renderReportMarkdown } from '../cost-tracker/reportBuilder.mjs'
import { collectUsageReportsWithFallback } from '../cost-tracker/usageParser.mjs'
import { createStageIndex, registerStage, validateAttempt, validateStageName } from './stageIndex.mjs'

const INDEX_FILE = 'stage_index.json'
const BACKUP_FILE = 'stage_index.json.bak'
const EVENTS_FILE = 'cost_events.jsonl'

function usageText() {
  return [
    'Usage:',
    '  strategy-test-cost init <runDir> [--run-id <id>]',
    '  strategy-test-cost start <runDir> <stage> [--attempt N]',
    '  strategy-test-cost end <runDir> <stage> [--attempt N]',
    '  strategy-test-cost aggregate <runDir> [--run-id <id>]',
  ].join('\n')
}

function readFlag(args, name) {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

async function readJson(absPath) {
  return JSON.parse(await readFile(absPath, 'utf8'))
}

async function writeJsonAtomic(absPath, value) {
  const tempPath = `${absPath}.tmp`
  const text = JSON.stringify(value, null, 2) + '\n'
  await writeFile(tempPath, text, 'utf8')
  await rename(tempPath, absPath)
}

async function writeStageIndex(runDir, index) {
  await writeJsonAtomic(join(runDir, INDEX_FILE), index)
  await writeJsonAtomic(join(runDir, BACKUP_FILE), index)
}

async function loadStageIndex(runDir) {
  return await readJson(join(runDir, INDEX_FILE))
}

async function ensureStageIndex(runDir, runId) {
  try {
    return await loadStageIndex(runDir)
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw error
    }

    const index = createStageIndex({ runId })
    await writeStageIndex(runDir, index)
    return index
  }
}

async function appendEvent(runDir, event) {
  await appendFile(join(runDir, EVENTS_FILE), `${JSON.stringify(event)}\n`, 'utf8')
}

function parseEvents(raw, registrationEvents = []) {
  const parsed = raw
    .trim()
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      try { return [JSON.parse(line)] } catch { return [] }
    })

  return [...registrationEvents, ...parsed]
}

async function collectRunUsage(runDir) {
  const reports = await collectUsageReportsWithFallback(runDir, {
    stageFiles: {
      __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
    },
    allowAgentUsageBlocks: false,
  })

  return reports[0] || null
}

export async function runStrategyTestCostCli(argv, {
  stdout = process.stdout,
  stderr = process.stderr,
  now = () => new Date().toISOString(),
} = {}) {
  const [subcommand, runDir, stage, ...rest] = argv

  if (!subcommand || !runDir) {
    stderr.write(`${usageText()}\n`)
    return 1
  }

  const explicitRunId = readFlag([stage, ...rest].filter(Boolean), '--run-id')
  const runId = explicitRunId || basename(runDir)

  if (subcommand === 'init') {
    await mkdir(runDir, { recursive: true })
    await writeStageIndex(runDir, createStageIndex({ runId }))
    stdout.write(`[strategy-test-cost] initialized ${runDir}\n`)
    return 0
  }

  if (subcommand === 'start' || subcommand === 'end') {
    const cleanStage = validateStageName(stage)
    const attempt = validateAttempt(readFlag(rest, '--attempt') || 1)

    await mkdir(runDir, { recursive: true })

    const index = await ensureStageIndex(runDir, runId)
    const { index: nextIndex } = registerStage(index, {
      stage: cleanStage,
      attempt,
      registeredAt: now(),
    })
    await writeStageIndex(runDir, nextIndex)

    const event = subcommand === 'start'
      ? buildStartEvent({ stage: cleanStage, attempt, timestamp: now() })
      : buildEndEvent({ stage: cleanStage, attempt, timestamp: now() })

    await appendEvent(runDir, event)
    return 0
  }

  if (subcommand === 'aggregate') {
    let index = null
    try { index = await loadStageIndex(runDir) } catch { index = null }

    let raw = ''
    try { raw = await readFile(join(runDir, EVENTS_FILE), 'utf8') } catch {}

    const registrationEvents = (index?.stages || []).map((entry) => ({
      kind: 'register',
      stage: entry.stage,
      attempt: entry.attempt,
      timestamp: entry.registered_at,
    }))

    const events = parseEvents(raw, registrationEvents)
    const reportRunId = explicitRunId || index?.run_id || basename(runDir)
    const runUsage = await collectRunUsage(runDir)
    const report = aggregateEvents({
      runId: reportRunId,
      events,
      usageReports: [],
      runUsage,
    })

    await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
    await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
    return 0
  }

  stderr.write(`${usageText()}\n`)
  return 1
}
