// `run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD]` (SPEC D4): metrics for existing runs, legacy
// `afternoon` runs included. Writes only <run>/metrics/; nothing else in a run changes. I/O edge.
import { join } from 'node:path'
import { listNames } from '../runstate/runFolder.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { pipelineOf } from './common.mjs'
import { writeRunMetrics } from './writeIo.mjs'

export const BACKFILL_USAGE = 'run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD]'
const SKIP_DIRS = Object.freeze(['registry', 'logs', 'fix-worktrees'])
const DATE_DIR = /^(\d{4}-\d{2}-\d{2})(-\d+)?$/

/** Pure: { ok, args } | { ok: false, errors }. */
export const parseBackfillArgs = (argv) => {
  const [verb, ...rest] = argv
  if (verb !== 'backfill') return { ok: false, errors: [`metrics needs a verb: backfill (got ${verb ?? 'none'})`] }
  const args = { pipeline: null, since: null }
  const errors = []
  for (let i = 0; i < rest.length; i += 2) {
    const key = { '--pipeline': 'pipeline', '--since': 'since' }[rest[i]]
    if (!key || rest[i + 1] === undefined) errors.push(`unknown or valueless argument ${rest[i]}`)
    else args[key] = rest[i + 1]
  }
  if (args.since !== null && !/^\d{4}-\d{2}-\d{2}$/.test(args.since)) errors.push('--since must be YYYY-MM-DD')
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

/** @returns {Promise<{ runs, records, invalid, unavailable, warnings }>} */
export const backfill = async ({ dataRoot, env, now, args }) => {
  const root = join(dataRoot, 'output', 'automation-review')
  const entries = await runFolders(root)
  const scoped = (await Promise.all(entries.map(async (e) => ((await inScope(args)(e)) ? e : null)))).filter(Boolean)
  const results = []
  for (const e of scoped) results.push(await writeRunMetrics({ runDir: e.runDir, dataRoot, env, now }))
  return {
    runs: results.length, records: results.reduce((s, r) => s + r.written, 0), invalid: results.reduce((s, r) => s + r.invalid, 0),
    unavailable: results.reduce((s, r) => s + r.unavailable, 0), warnings: results.flatMap((r) => r.warnings),
  }
}
