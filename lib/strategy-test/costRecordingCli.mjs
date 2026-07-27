import { appendFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { aggregateEvents, buildEndEvent, buildStartEvent } from '../cost-tracker/index.mjs'
import { renderReportMarkdown } from '../cost-tracker/reportBuilder.mjs'
import { readCanonicalRunUsage as readRunUsageFile } from '../cost-tracker/runUsageReader.mjs'
import { collectUsageReportsWithFallback } from '../cost-tracker/usageParser.mjs'
import { createStageIndex, registerStage, validateAttempt, validateStageName } from './stageIndex.mjs'

const INDEX_FILE = 'stage_index.json'
const BACKUP_FILE = 'stage_index.json.bak'
const EVENTS_FILE = 'cost_events.jsonl'
const RUN_LEVEL_STAGE_KEY = '__run__'

function usageText() {
  return [
    'Usage:',
    '  strategy-test-cost init <runDir> [--run-id <id>]',
    '  strategy-test-cost start <runDir> <stage> [--attempt N] [--run-id <id>]',
    '  strategy-test-cost end <runDir> <stage> [--attempt N] [--run-id <id>]',
    '  strategy-test-cost aggregate <runDir> [--run-id <id>] [--run-usage <path>]',
  ].join('\n')
}

function readFlagValue(args, name) {
  const index = args.indexOf(name)
  if (index === -1) return undefined

  const value = args[index + 1]
  if (!value || value.startsWith('--')) {
    throw new Error(`${name} requires a value`)
  }

  return value
}

function normalizeStageArgument(stage) {
  if (!stage || stage.startsWith('--')) {
    throw new Error('Stage name must not be empty')
  }

  return validateStageName(stage)
}

async function readJson(absPath) {
  return JSON.parse(await readFile(absPath, 'utf8'))
}

export async function writeTextAtomic(absPath, text, {
  write = writeFile,
  move = rename,
} = {}) {
  const tempPath = `${absPath}.tmp`
  await write(tempPath, text, 'utf8')
  await move(tempPath, absPath)
}

export async function writeJsonAtomic(absPath, value, options) {
  const text = JSON.stringify(value, null, 2) + '\n'
  await writeTextAtomic(absPath, text, options)
}

async function writeStageIndex(runDir, index) {
  await writeJsonAtomic(join(runDir, INDEX_FILE), index)
  await writeJsonAtomic(join(runDir, BACKUP_FILE), index)
}

async function pathExists(absPath) {
  try {
    await stat(absPath)
    return true
  } catch {
    return false
  }
}

async function restorePrimaryIndex(primaryPath, recovered, stderr) {
  try {
    await writeJsonAtomic(primaryPath, recovered)
  } catch (error) {
    stderr.write(`[strategy-test-cost] warning: could not rewrite recovered stage_index.json (${error.message})\n`)
  }
}

async function loadStageIndex(runDir, {
  recoverFromBackup = false,
  repairPrimary = false,
  stderr = process.stderr,
} = {}) {
  const primaryPath = join(runDir, INDEX_FILE)
  const backupPath = join(runDir, BACKUP_FILE)

  try {
    return await readJson(primaryPath)
  } catch (error) {
    if (!recoverFromBackup) throw error

    if (!await pathExists(backupPath)) {
      throw error
    }

    const recovered = await readJson(backupPath)
    stderr.write('[strategy-test-cost] recovered stage_index.json from .bak\n')
    if (repairPrimary) {
      await restorePrimaryIndex(primaryPath, recovered, stderr)
    }
    return recovered
  }
}

async function loadStageIndexForAggregate(runDir, stderr) {
  try {
    return await loadStageIndex(runDir, {
      recoverFromBackup: true,
      repairPrimary: true,
      stderr,
    })
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    stderr.write(`[strategy-test-cost] warning: ignoring unreadable stage_index.json (${error.message})\n`)
    return null
  }
}

function dedupeStageEntries(index, stderr) {
  if (!index) return null

  const seen = new Set()
  const stages = []

  for (const entry of index.stages || []) {
    const key = `${entry.stage}::${entry.attempt}`
    if (seen.has(key)) {
      stderr.write(`[strategy-test-cost] warning: duplicate stage_index entry ignored for ${entry.stage}#${entry.attempt}\n`)
      continue
    }
    seen.add(key)
    stages.push(entry)
  }

  return { ...index, stages }
}

function parseEvents(raw, registrationEvents = [], stderr = process.stderr) {
  const parsed = raw
    .split('\n')
    .flatMap((line, index) => {
      if (!line.trim()) {
        return []
      }

      try {
        return [JSON.parse(line)]
      } catch {
        stderr.write(`[strategy-test-cost] skipping corrupt events line ${index + 1}\n`)
        return []
      }
    })

  return [...registrationEvents, ...parsed]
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

// Phase 4a (A5 / item 1): stages whose usage artifact lives at a single, stable
// path relative to runDir — the same shape RUN_LEVEL_STAGE_KEY already used, just
// keyed by the REAL pipeline stage name instead of the run-level fallback key.
// 'dependency_classification' pairs with the dep-classifier.usage.json sidecar
// Phase 4b's dep-classifier fix writes (its own output_file is objects_to_create.json,
// a JSON file parseAgentUsageBlock can never parse — see runUsageAggregator.mjs).
// 'final_report' reads its own output file directly since qa-run-summarizer writes
// markdown, not JSON — no sidecar needed. Deliberately NOT covered here:
// object_creation/execution (many per-unit files, already summed elsewhere for
// run_usage.json — attributing them per-stage needs a summing capability this
// candidates-list, first-match mechanism doesn't have) and test_plan (shard count
// varies per run, not a fixed candidate list). Extending stageFiles is additive —
// a stage with none of its candidates present reports 'not_reported', never throws.
const PER_STAGE_USAGE_FILES = {
  dependency_classification: { candidates: ['dep-classifier.usage.json'], attempt: 1 },
  final_report: { candidates: ['final_report.md'], attempt: 1 },
}

async function collectRunUsage(runDir, stderr = process.stderr) {
  const reports = await collectUsageReportsWithFallback(runDir, {
    stageFiles: {
      [RUN_LEVEL_STAGE_KEY]: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
      ...PER_STAGE_USAGE_FILES,
    },
    allowAgentUsageBlocks: false,
    onWarning: (message) => stderr.write(`${message}\n`),
  })

  const runLevelReport = reports.find((r) => r.stage === RUN_LEVEL_STAGE_KEY)
  const runLevel = runLevelReport ? { source: runLevelReport.source, tokens: runLevelReport.tokens } : null
  const perStage = reports.filter((r) => r.stage !== RUN_LEVEL_STAGE_KEY)

  return { runLevel, perStage }
}

async function readCanonicalRunUsage(path, stderr) {
  let parsed
  try {
    parsed = await readRunUsageFile(path)
  } catch (error) {
    stderr.write(`[strategy-test-cost] error: RUN_USAGE_INVALID — ${error.message}\n`)
    return { ok: false }
  }
  if (!parsed) {
    stderr.write(`[strategy-test-cost] error: RUN_USAGE_INVALID — file not found\n`)
    return { ok: false }
  }
  try {
    const required = ['requested', 'captured_keys', 'missing_keys', 'coverage_status', 'breakdown_status', 'totals']
    for (const key of required) {
      if (!(key in parsed)) throw new Error(`missing field ${key}`)
    }
    if (!Array.isArray(parsed.captured_keys)) throw new Error('captured_keys must be an array')
    if (!Array.isArray(parsed.missing_keys)) throw new Error('missing_keys must be an array')
    if (typeof parsed.totals !== 'object' || parsed.totals === null) throw new Error('totals must be an object')
    const numericFields = ['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens', 'total_tokens']
    for (const f of numericFields) {
      if (parsed.totals[f] !== undefined && typeof parsed.totals[f] !== 'number') throw new Error(`totals.${f} must be a number`)
    }
    return { ok: true, canonical: parsed }
  } catch (error) {
    stderr.write(`[strategy-test-cost] error: RUN_USAGE_INVALID — ${error.message}\n`)
    return { ok: false }
  }
}

export function buildRunUsageCapture(canonical) {
  const captured = canonical.captured_keys.length > 0
  return {
    requested: Boolean(canonical.requested),
    captured,
    source: canonical.source || 'run_usage.json',
    captured_keys: [...canonical.captured_keys],
    missing_keys: [...canonical.missing_keys],
    coverage_status: canonical.coverage_status,
    breakdown_status: canonical.breakdown_status,
    tool_uses: Number(canonical.totals?.tool_uses ?? 0),
    duration_ms: Number(canonical.totals?.duration_ms ?? 0),
  }
}

function runUsageHeading(source) {
  if (source === 'subagent_aggregate') return 'Run usage (subagent aggregate; orchestrator session not measured)'
  if (source === 'legacy_top_level') return 'Run usage (legacy shape)'
  return 'Run usage capture'
}

function renderRunUsageCaptureSection(capture) {
  if (!capture) return ''
  const lines = ['', `## ${runUsageHeading(capture.source)}`, '']
  if (capture.coverage_status === 'not_reported') {
    lines.push('Token totals not reported.')
  } else {
    const n = capture.captured_keys.length
    const m = n + capture.missing_keys.length
    if (capture.breakdown_status === 'total_only') {
      lines.push(`Exact total_tokens captured for ${n}/${m} usage keys; input/output breakdown not reported.`)
    } else if (capture.breakdown_status === 'exact_breakdown') {
      lines.push(`Exact input/output breakdown captured for ${n}/${m} usage keys.`)
    }
  }
  return `${lines.join('\n')}\n`
}

async function readEventsRaw(runDir, stderr) {
  try {
    return await readFile(join(runDir, EVENTS_FILE), 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return ''
    }

    stderr.write(`[strategy-test-cost] error: unable to read ${EVENTS_FILE} (${error.message})\n`)
    return null
  }
}

async function lastEventForStage(runDir, stage) {
  const raw = await readEventsRaw(runDir, { write() {} })
  if (!raw) return null
  let last = null
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    let parsed
    try { parsed = JSON.parse(line) } catch { continue }
    if (parsed?.stage === stage && (parsed.kind === 'start' || parsed.kind === 'end')) {
      last = parsed
    }
  }
  return last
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

  let explicitRunId
  try {
    const runIdArgs = subcommand === 'start' || subcommand === 'end'
      ? rest
      : [stage, ...rest].filter(Boolean)
    explicitRunId = readFlagValue(runIdArgs, '--run-id')
  } catch (error) {
    stderr.write(`[strategy-test-cost] error: ${error.message}\n`)
    return 1
  }

  const runId = explicitRunId || basename(runDir)

  if (subcommand === 'init') {
    await mkdir(runDir, { recursive: true })
    await ensureStageIndex(runDir, runId)
    stdout.write(`[strategy-test-cost] initialized ${runDir}\n`)
    return 0
  }

  if (subcommand === 'start' || subcommand === 'end') {
    let cleanStage, attempt
    try {
      cleanStage = normalizeStageArgument(stage)
      attempt = validateAttempt(readFlagValue(rest, '--attempt') || 1)
    } catch (error) {
      stderr.write(`[strategy-test-cost] error: ${error.message}\n`)
      return 1
    }

    await mkdir(runDir, { recursive: true })

    const index = await ensureStageIndex(runDir, runId)
    const { index: nextIndex } = registerStage(index, {
      stage: cleanStage,
      attempt,
      registeredAt: now(),
    })
    await writeStageIndex(runDir, nextIndex)

    const last = await lastEventForStage(runDir, cleanStage)
    if (subcommand === 'start' && last?.kind === 'start') return 0
    if (subcommand === 'end' && last?.kind === 'end') return 0

    const event = subcommand === 'start'
      ? buildStartEvent({ stage: cleanStage, attempt, timestamp: now() })
      : buildEndEvent({ stage: cleanStage, attempt, timestamp: now() })

    await appendEvent(runDir, event)
    return 0
  }

  if (subcommand === 'aggregate') {
    if (!await pathExists(runDir)) {
      stderr.write('[strategy-test-cost] error: run directory does not exist\n')
      return 1
    }

    let runUsagePath
    try {
      const aggregateArgs = [stage, ...rest].filter(Boolean)
      runUsagePath = readFlagValue(aggregateArgs, '--run-usage')
    } catch (error) {
      stderr.write(`[strategy-test-cost] error: ${error.message}\n`)
      return 1
    }

    const index = dedupeStageEntries(await loadStageIndexForAggregate(runDir, stderr), stderr)
    const raw = await readEventsRaw(runDir, stderr)
    if (raw === null) {
      return 1
    }

    if (explicitRunId && index?.run_id && explicitRunId !== index.run_id) {
      stderr.write(`[strategy-test-cost] warning: aggregate --run-id (${explicitRunId}) overrides stored run_id (${index.run_id})\n`)
    }

    const registrationEvents = (index?.stages || []).map((entry) => ({
      kind: 'register',
      stage: entry.stage,
      attempt: entry.attempt,
      timestamp: entry.registered_at,
    }))

    const events = parseEvents(raw, registrationEvents, stderr)
    const reportRunId = explicitRunId || index?.run_id || basename(runDir)
    const { runLevel: runUsage, perStage } = await collectRunUsage(runDir, stderr)
    const report = aggregateEvents({
      runId: reportRunId,
      events,
      usageReports: perStage,
      runUsage,
    })

    if (runUsagePath) {
      const result = await readCanonicalRunUsage(runUsagePath, stderr)
      if (!result.ok) return 1
      report.run_usage_capture = buildRunUsageCapture(result.canonical)
      const ct = result.canonical.totals
      report.totals = {
        ...report.totals,
        input_tokens: ct.input_tokens ?? 0,
        output_tokens: ct.output_tokens ?? 0,
        cache_read_tokens: ct.cache_read_tokens ?? 0,
        cache_creation_tokens: ct.cache_creation_tokens ?? 0,
        total_tokens: ct.total_tokens,
        total_tokens_scope: ct.total_tokens_scope,
      }
    }

    await writeJsonAtomic(join(runDir, 'cost_report.json'), report)
    const mdSection = renderRunUsageCaptureSection(report.run_usage_capture)
    await writeTextAtomic(join(runDir, 'cost_report.md'), renderReportMarkdown(report) + mdSection)
    return 0
  }

  stderr.write(`${usageText()}\n`)
  return 1
}
