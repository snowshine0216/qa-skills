// `run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD] [--dry-run]` (SPEC D4): metrics for existing runs,
// legacy `afternoon` runs included, then the saved scheduled sessions of those runs (logs/sessions, one reported
// attempt each: sessionFilesIo.mjs; SPEC-areview-scheduled "Backfill"). Writes only <run>/metrics/; nothing else in a
// run changes. --dry-run writes nothing: the run records are not rebuilt and each session is priced against the
// records already on disk, its status the one a real backfill would reach on them. I/O edge.
import { join } from 'node:path'
import { listNames } from '../runstate/runFolder.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { pipelineOf } from './common.mjs'
import { backfillSessions } from './sessionFilesIo.mjs'
import { writeRunMetrics } from './writeIo.mjs'

export const BACKFILL_USAGE = 'run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD] [--dry-run]'
const SKIP_DIRS = Object.freeze(['registry', 'logs', 'fix-worktrees'])
const DATE_DIR = /^(\d{4}-\d{2}-\d{2})(-\d+)?$/

const VALUE_FLAGS = Object.freeze({ '--pipeline': 'pipeline', '--since': 'since' })

// argv after the verb → [flag, value|null] tokens (--dry-run takes no value).
const tokensOf = (rest, i = 0) => {
  if (i >= rest.length) return []
  if (rest[i] === '--dry-run') return [['--dry-run', null], ...tokensOf(rest, i + 1)]
  return [[rest[i], rest[i + 1]], ...tokensOf(rest, i + 2)]
}

const tokenError = ([flag, value]) => (flag === '--dry-run' || (VALUE_FLAGS[flag] && value !== undefined) ? [] : [`unknown or valueless argument ${flag}`])

/** Pure: { ok, args: { pipeline, since, dryRun } } | { ok: false, errors }. */
export const parseBackfillArgs = (argv) => {
  const [verb, ...rest] = argv
  if (verb !== 'backfill') return { ok: false, errors: [`metrics needs a verb: backfill (got ${verb ?? 'none'})`] }
  const tokens = tokensOf(rest)
  const values = Object.fromEntries(tokens.filter(([f, v]) => VALUE_FLAGS[f] && v !== undefined).map(([f, v]) => [VALUE_FLAGS[f], v]))
  const args = { pipeline: null, since: null, ...values, dryRun: tokens.some(([f]) => f === '--dry-run') }
  const errors = [...tokens.flatMap(tokenError), ...(args.since !== null && !/^\d{4}-\d{2}-\d{2}$/.test(args.since) ? ['--since must be YYYY-MM-DD'] : [])]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, args }
}

const runFolders = async (root) => {
  const profiles = (await listNames(root)).filter((n) => !SKIP_DIRS.includes(n) && !n.includes('.'))
  const nested = await Promise.all(profiles.map(async (p) => (await listNames(join(root, p))).filter((n) => DATE_DIR.test(n)).map((n) => ({ profile: p, folder: n, runDir: join(root, p, n) }))))
  return nested.flat()
}

// A legacy afternoon run mixes views: it is in scope when any of its cases belongs to the pipeline.
const casePipelines = async (entry) => {
  const run = await readJsonOrNull(join(entry.runDir, 'run.json'))
  const cases = await readCases(entry.runDir).catch(() => [])
  return new Set([entry.profile, ...cases.map((c) => pipelineOf(c, { profile: entry.profile })), ...(run?.round?.roundId ? [run.round.roundId.split('@')[0]] : [])])
}

const inScope = (args) => async (entry) => {
  if (args.since !== null && DATE_DIR.exec(entry.folder)[1] < args.since) return false
  return args.pipeline === null || (await casePipelines(entry)).has(args.pipeline)
}

const NO_WRITES = Object.freeze({ written: 0, invalid: 0, unavailable: 0, warnings: [] })

const writeRuns = async ({ scoped, dataRoot, env, now, dryRun }) => {
  if (dryRun) return []
  const results = []
  for (const e of scoped) results.push(await writeRunMetrics({ runDir: e.runDir, dataRoot, env, now }))
  return results
}

// A session is in scope when its run is; one with no run is listed only when nothing narrows the backfill.
const sessionScope = (args, scoped) => {
  const runIds = new Set(scoped.map((e) => `${e.profile}:${e.folder}`))
  const narrowed = args.pipeline !== null || args.since !== null
  return (runId) => (runId === null ? !narrowed : runIds.has(runId))
}

const sum = (results, key) => [NO_WRITES, ...results].reduce((s, r) => s + r[key], 0)

/** @returns {Promise<{ runs, records, invalid, unavailable, warnings, sessions, dryRun }>} */
export const backfill = async ({ dataRoot, env, now, args }) => {
  const root = join(dataRoot, 'output', 'automation-review')
  const entries = await runFolders(root)
  const scoped = (await Promise.all(entries.map(async (e) => ((await inScope(args)(e)) ? e : null)))).filter(Boolean)
  const dryRun = args.dryRun === true
  const results = await writeRuns({ scoped, dataRoot, env, now, dryRun })
  const sessions = await backfillSessions({ dataRoot, now, dryRun, inScope: sessionScope(args, scoped) }).catch(() => [])
  return {
    dryRun, runs: scoped.length, records: sum(results, 'written'), invalid: sum(results, 'invalid'),
    unavailable: sum(results, 'unavailable'), warnings: results.flatMap((r) => r.warnings), sessions,
  }
}
