// `run.sh metrics session --file <json> --letter <A|B|C|D> --run-id <id> [--case <caseKey>]` (SPEC-areview-scheduled).
// I/O edge: reads one saved `claude -p` session JSON and the run's records and stamps, applies the session
// (sessionAttempt.mjs), validates and writes (dryRun: everything but the write). Best effort: a metrics problem is one `metrics: <reason>` warning and
// exit 0; only bad usage is exit 1 (the caller, cli/metrics.mjs). The run folder resolves under the data root
// (the primary checkout; QA_SKILLS_MAIN_ROOT overrides) like every other automation-review write.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { runFolderOf } from '../../../../../lib/qa-review/dataRoot.mjs'
import { readTaskMetrics, validateTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { isoOf } from './common.mjs'
import { readRunFacts } from './factsIo.mjs'
import { applySession, SESSION_LETTERS, sessionTaskTypeOf } from './sessionAttempt.mjs'
import { sessionJsonCost } from './sessionJson.mjs'

export const SESSION_USAGE = 'run.sh metrics session --file <json> --letter <A|B|C|D> --run-id <id> [--case <caseKey>]'
const COMMAND = 'metrics session'
const FLAGS = Object.freeze({ '--file': 'file', '--letter': 'letter', '--run-id': 'runId', '--case': 'caseKey' })
const RUN_ID = /^[A-Za-z0-9_-]+:\d{4}-\d{2}-\d{2}(-\d+)?$/
const NEEDS_CASE = Object.freeze(['D'])

const argErrors = (args) => [
  ...(args.file ? [] : ['--file is required']),
  ...(Object.hasOwn(SESSION_LETTERS, args.letter ?? '') ? [] : ['--letter must be A, B, C or D']),
  ...(RUN_ID.test(args.runId ?? '') ? [] : ['--run-id must be <profile>:<YYYY-MM-DD>[-n]']),
  ...(NEEDS_CASE.includes(args.letter) && !args.caseKey ? [`--case is required for session ${args.letter}`] : []),
]

/** Pure: { ok, args } | { ok: false, errors }. */
export const parseSessionArgs = (argv) => {
  const [, ...rest] = argv
  const pairs = Array.from({ length: Math.ceil(rest.length / 2) }, (_, i) => [rest[2 * i], rest[2 * i + 1]])
  const unknown = pairs.filter(([flag, value]) => !FLAGS[flag] || value === undefined).map(([flag]) => `unknown or valueless argument ${flag}`)
  const args = { file: null, letter: null, runId: null, caseKey: null, ...Object.fromEntries(pairs.filter(([f, v]) => FLAGS[f] && v !== undefined).map(([f, v]) => [FLAGS[f], v])) }
  const errors = [...unknown, ...argErrors(args)]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, args }
}

const STAMP_IN_NAME = /-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-[A-D]\.json$/

/** Pure: the session start. scheduled.sh names the file <profile>-<UTC start>-<letter>.json; else mtime less the wall time. */
export const startedAtOfFile = (path, { mtimeMs, wallSeconds }) => {
  const m = STAMP_IN_NAME.exec(path)
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`
  return isoOf(new Date(mtimeMs - (wallSeconds ?? 0) * 1000))
}

const skipped = (status, reason) => ({ exitCode: 0, command: COMMAND, status, written: 0, warnings: [`metrics: ${reason}`] })

export const readSessionCost = (file) => {
  try {
    return sessionJsonCost(JSON.parse(readFileSync(file, 'utf8')))
  } catch (error) {
    return { problem: `session JSON unreadable (${error.code ?? 'not JSON'})` }
  }
}

const invalidOf = (changed, runDir) => changed.flatMap((r) => validateTaskMetrics(r, { runDir }).map((e) => `${r.task_id}: ${e}`))

const apply = async ({ dataRoot, now, args, runDir, cost, dryRun }) => {
  const facts = await readRunFacts({ runDir, dataRoot })
  const stamps = [...(facts?.runStamps ?? []), ...(facts?.fixes ?? []).flatMap((f) => f.stamps)]
  const records = readTaskMetrics(runDir).filter((r) => r.errors.length === 0).map((r) => r.record)
  const startedAt = startedAtOfFile(args.file, { mtimeMs: statSync(args.file).mtimeMs, wallSeconds: cost.wallSeconds })
  const out = applySession({ records, letter: args.letter, caseKey: args.caseKey, cost, startedAt, stamps, now: isoOf(now) })
  if (out.status === 'no-record') return { ...skipped('no-record', `no ${sessionTaskTypeOf(args.letter, args.caseKey)} record for session ${args.letter} in ${args.runId}`), usd: cost.usd }
  const invalid = invalidOf(out.changed, runDir)
  if (invalid.length > 0) return { ...skipped('invalid', invalid[0]), usd: cost.usd }
  if (!dryRun) out.changed.forEach((record) => writeTaskMetrics(runDir, record, { now }))
  return { exitCode: 0, command: COMMAND, status: out.status, taskId: out.taskId, sessionId: cost.sessionId, usd: cost.usd, written: dryRun ? 0 : out.changed.length, warnings: [] }
}

/** @returns {Promise<{ exitCode: 0, command, status, written, warnings, taskId?, sessionId?, usd? }>} never throws; dryRun writes nothing */
export const recordSession = async ({ dataRoot, now, args, dryRun = false }) => {
  try {
    const runDir = runFolderOf(dataRoot, args.runId)
    if (!runDir || !existsSync(join(runDir, 'run.json'))) return skipped('skipped', `no run folder for ${args.runId}`)
    const cost = readSessionCost(args.file)
    if (cost.problem) return skipped('skipped', cost.problem)
    return await apply({ dataRoot, now, args, runDir, cost, dryRun })
  } catch (error) {
    return skipped('skipped', String(error.message).split('\n')[0])
  }
}
