// Each skill's own builder, called for the backfill without writing anything (design-backfill.md T35). I/O,
// read-only: qa-test-plan planRecords.mjs (gatherPlanRounds, or the synthetic r1); qa-test-run gatherTestRun
// (finished or paused runs only); qa-wdio-author gatherAuthorRun; qa-wdio-fix-jobs gatherWdioFix, keeping only the
// last round's record (decision 4); defect-verify writeEndMetrics with capture deps: its writeTaskMetrics pushes to
// an array, sessionPeers is () => [] (so no verify_batch record), and every other dep only reads, so the path writes
// no trace, versions or warning files. now = the run's latest stamp time, so recorded_at is stable. No SKILL.md is
// read, so harness_version is 'unknown' (decision 6). A builder that throws is BUILD_FAILED (blocking).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { readEffort } from '../../../../../lib/task-metrics/effortIo.mjs'
import { loadSessionUsage } from '../../../../defect-verify/scripts/lib/cost/sessionLogs.mjs'
import { writeEndMetrics } from '../../../../defect-verify/scripts/lib/verify/taskMetricsEnd.mjs'
import { gatherTestRun } from '../../../../qa-test-run/scripts/lib/metrics/writeIo.mjs'
import { gatherAuthorRun } from '../../../../qa-wdio-author/scripts/lib/metrics/writeIo.mjs'
import { gatherWdioFix } from '../../../../qa-wdio-fix-jobs/scripts/lib/metrics/writeIo.mjs'
import { planRecords } from './planRecords.mjs'

const NO_SKILL_MD = ''
const VERDICTLESS = 'no verdict recorded'

const latest = (values) => values.filter(Boolean).sort().at(-1) ?? null

/** inventory run → the Date of its latest stamp end (or start), or null. */
export const runNow = (run) => {
  const iso = latest(run.sessions.map((s) => s.endedAt ?? s.startedAt))
  return iso === null ? null : new Date(iso)
}

const testRun = async ({ dir, run, now, projectsDir }) => {
  const [, jiraKey, , runId] = run.runDir.split('/')
  const { record, state } = await gatherTestRun({ runDir: dir, jiraKey, runId, now, projectsDir, skillMdPath: NO_SKILL_MD })
  return { records: record ? [record] : [], problems: record ? [] : [{ code: 'BUILDER_SKIPPED', detail: `run state ${state ?? 'unknown'} is not finished or paused` }] }
}

const author = async ({ dir, now, projectsDir }) => ({ records: [gatherAuthorRun({ runDir: dir, now, projectsDir, skillMdPath: NO_SKILL_MD }).record], problems: [] })

const fixJobs = async ({ dir, now, projectsDir }) => ({ records: gatherWdioFix({ runDir: dir, now, projectsDir, skillMdPath: NO_SKILL_MD }).records.slice(-1), problems: [] })

const isFile = (path) => existsSync(path) && statSync(path).isFile()

const parseLine = (line) => {
  try {
    return [JSON.parse(line)]
  } catch {
    return []
  }
}

// <runDir>/trace.jsonl as records, as defect-verify's entry reads it: missing = empty, a bad line skipped.
const readTrace = (runDir) => {
  const path = join(runDir, 'trace.jsonl')
  return isFile(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).flatMap(parseLine) : []
}

const captureDeps = ({ now, projectsDir, captured }) => ({
  readTrace,
  loadSession: (runDir, opts = {}) => loadSessionUsage({ runDir, env: { CLAUDE_PROJECTS_DIR: projectsDir }, names: opts.names }),
  readJson: (path) => JSON.parse(readFileSync(path, 'utf8')),
  readText: (path) => readFileSync(path, 'utf8'),
  isFile,
  listDir: (path) => (existsSync(path) ? readdirSync(path) : []),
  sessionPeers: () => [],
  readEffort,
  writeTaskMetrics: (runDir, record) => captured.push({ runDir, record }),
  now: () => now,
  skillMdPath: NO_SKILL_MD,
})

const defectVerify = async ({ dir, now, projectsDir }) => {
  const captured = []
  const warning = await writeEndMetrics(dir, captureDeps({ now, projectsDir, captured }))
  const own = captured.filter((c) => c.runDir === dir).map((c) => c.record)
  const quiet = warning === '' || warning.includes(VERDICTLESS)
  return { records: own, problems: quiet ? [] : [{ code: 'BUILDER_WARNING', detail: warning.trim() }] }
}

const ADAPTERS = Object.freeze({
  'qa-test-run': testRun, 'qa-wdio-author': author, 'qa-wdio-fix-jobs': fixJobs, 'defect-verify': defectVerify,
  'qa-test-plan': async (ctx) => planRecords(ctx),
})

const messageOf = (err) => (err instanceof Error ? err.message : String(err))

/** { run (chosen run, with sessions), outputRoot, mainRoot, projectsDir } → { records, problems }. Never writes. */
export const buildRunRecords = async ({ run, outputRoot, mainRoot, projectsDir }) => {
  const now = runNow(run)
  if (now === null) return { records: [], problems: [{ code: 'BUILD_FAILED', detail: 'no stamp time' }] }
  try {
    return await ADAPTERS[run.skill]({ dir: join(outputRoot, run.runDir), run, mainRoot, projectsDir, now, transcript: run.source === 'transcript' })
  } catch (err) {
    return { records: [], problems: [{ code: 'BUILD_FAILED', detail: messageOf(err) }] }
  }
}
