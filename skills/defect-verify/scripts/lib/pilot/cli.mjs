// `pilot sample` / `pilot check`: the read-only sampling mode. Jira and filesystem I/O arrive through deps:
//   listIssues(where) -> issues   mainRoot()   listDir(path)   makeDir(path)   writeJson(path, v)   readJson(path)
//   now() -> Date   random() -> [0, 1)   env (runtime name)   writeStamp({ runDir, phase }) -> { code, stderr }
//   metrics (optional): pilotMetricsEnd.mjs deps; without it check writes no task-metrics records.
// sample stamps the session start and check its end (a failed stamp is a warning), so check can price
// the pilot session into task-metrics records. Pilot mode never writes to Jira and never runs a browser case.
import { join } from 'node:path'
import { runtimeOf } from '../../../../../lib/run-receipt/session.mjs'
import { splitOrderBy, summarizeIssue } from '../verify/query.mjs'
import { firstFreeRunName } from '../verify/runDir.mjs'
import { DEFAULT_COUNT, PILOT_FILTER_ID, PILOT_JQL, parseSeed, randomSeed, sampleIssues } from './sample.mjs'
import { ASSESSMENTS_FILE, PILOT_OUTPUT, SAMPLE_FILE, SUMMARY_FILE, isPilotDir, pilotFolderName } from './pilotDir.mjs'
import { summarizeAssessments, validateAssessments } from './assessments.mjs'
import { writePilotMetrics } from './pilotMetricsEnd.mjs'
import { stampWarning } from '../verify/runVerbs.mjs'

export { ASSESSMENTS_FILE, SAMPLE_FILE, SUMMARY_FILE }

export const PILOT_USAGE = [
  '  pilot sample [--count N] [--seed S] [--json]     Seeded random sample (default 5) of the RTT Ready For Validation',
  `                                                   queue (filter ${PILOT_FILTER_ID}); writes <PILOT_DIR>/${SAMPLE_FILE}, prints PILOT_DIR=`,
  `  pilot check <PILOT_DIR>                          Validate ${ASSESSMENTS_FILE} against the sample, write ${SUMMARY_FILE}`,
].join('\n')

const ok = (stdout, stderr = '') => ({ code: 0, stdout, stderr })
const fail = (code, stderr) => ({ code, stdout: '', stderr })
const describe = (err) => (err instanceof Error ? err.message : String(err))

const stamp = (runDir, phase, deps) => {
  const text = stampWarning({ runDir, phase }, deps.writeStamp)
  return text ? `defect-verify warning: ${text}\n` : ''
}

const FLAGS = new Set(['--count', '--seed'])

const parseSampleArgs = (args) => {
  const json = args.includes('--json')
  const rest = args.filter((a) => a !== '--json')
  const pairs = rest.filter((_, i) => i % 2 === 0).map((flag, i) => [flag, rest[i * 2 + 1]])
  const bad = pairs.find(([flag, value]) => !FLAGS.has(flag) || value === undefined)
  if (bad) return { error: `pilot sample: unexpected ${bad[0]}${bad[1] === undefined ? ' (needs a value)' : ''}` }
  const flags = Object.fromEntries(pairs)
  const count = flags['--count'] === undefined ? DEFAULT_COUNT : Number(flags['--count'])
  if (!Number.isInteger(count) || count < 1) return { error: 'pilot sample: --count must be a positive integer' }
  if (flags['--seed'] === undefined) return { json, count, seed: null }
  const { seed, error } = parseSeed(flags['--seed'])
  return error ? { error: `pilot sample: ${error}` } : { json, count, seed }
}

const sampleRecord = ({ population, picked, count, seed, now }) => ({
  filterId: PILOT_FILTER_ID,
  jql: PILOT_JQL,
  queriedAt: now.toISOString(),
  seed,
  count,
  populationSize: population.length,
  population: population.map((i) => i.key).sort(),
  sample: picked.map(summarizeIssue).map(({ key, summary, priority, updated, labels }) => ({ key, summary, priority, updated, labels })),
})

const renderSample = (record) => [
  `Sampled ${record.sample.length} of ${record.populationSize} RTT defects (filter ${record.filterId}, seed ${record.seed}):`,
  ...record.sample.map((s) => `  ${s.key}\t${s.priority || '-'}\t${s.summary}`),
  `Replay: run.sh pilot sample --count ${record.count} --seed ${record.seed}`,
].join('\n') + '\n'

const makePilotDir = (now, deps) => {
  const parent = join(deps.mainRoot(), ...PILOT_OUTPUT)
  const dir = join(parent, firstFreeRunName(pilotFolderName({ now, runtime: runtimeOf(deps.env).runtime }), deps.listDir(parent)))
  deps.makeDir(dir)
  return dir
}

const runSample = async (args, deps) => {
  const opts = parseSampleArgs(args)
  if (opts.error) return fail(1, `${opts.error}\n`)
  let population
  try {
    population = await deps.listIssues(splitOrderBy(PILOT_JQL).where)
  } catch (err) {
    return fail(3, `pilot sample failed: Jira error: ${describe(err)}\n`)
  }
  if (population.length === 0) return ok('No RTT defects in Ready For Validation.\n')
  const seed = opts.seed ?? randomSeed(deps.random)
  const now = deps.now()
  const record = sampleRecord({ population, picked: sampleIssues(population, { count: opts.count, seed }), count: opts.count, seed, now })
  const dir = makePilotDir(now, deps)
  deps.writeJson(join(dir, SAMPLE_FILE), record)
  const stamped = stamp(dir, 'start', deps)
  const body = opts.json ? `${JSON.stringify(record, null, 2)}\n` : renderSample(record)
  return ok(`PILOT_DIR=${dir}\n${body}`, stamped)
}

const readOrError = (path, deps) => {
  try {
    return { value: deps.readJson(path) }
  } catch (err) {
    return { error: `pilot check: cannot read ${path}: ${describe(err)}` }
  }
}

const renderSummary = (s) => [
  `${s.testable}/${s.sampled} testable`,
  ...Object.entries(s.byCategory).map(([category, n]) => `  ${category}: ${n}`),
  ...s.rows.map((r) => `  ${r.key}\t${r.testable ? 'testable' : r.category}\t${r.reason}`),
].join('\n') + '\n'

const runCheck = async (args, deps) => {
  const [dir] = args
  if (!isPilotDir(dir)) return fail(1, 'pilot check needs a PILOT_DIR below output/defect-verify/_pilot/ (the path pilot sample printed)\n')
  const sample = readOrError(join(dir, SAMPLE_FILE), deps)
  if (sample.error) return fail(1, `${sample.error}\n`)
  const assessed = readOrError(join(dir, ASSESSMENTS_FILE), deps)
  if (assessed.error) return fail(1, `${assessed.error}\n`)
  const keys = (sample.value.sample ?? []).map((s) => s.key)
  const errors = validateAssessments(keys, assessed.value)
  if (errors.length) return fail(1, `pilot check: ${ASSESSMENTS_FILE} has ${errors.length} problem(s):\n${errors.map((e) => `  ${e}`).join('\n')}\n`)
  const summary = { seed: sample.value.seed, populationSize: sample.value.populationSize, ...summarizeAssessments(keys, assessed.value) }
  deps.writeJson(join(dir, SUMMARY_FILE), summary)
  const stamped = stamp(dir, 'end', deps)
  const metrics = deps.metrics ? await writePilotMetrics(dir, summary.rows, deps.metrics) : ''
  return ok(renderSummary(summary), stamped + metrics)
}

const SUBVERBS = { sample: runSample, check: runCheck }

export const runPilot = async (args, deps) => {
  const [sub, ...rest] = args
  const handler = SUBVERBS[sub]
  if (!handler) return fail(1, `Usage:\n${PILOT_USAGE}\n`)
  return handler(rest, deps)
}
