// The scheduled.sh helper (T24, ADR 0054). scheduled.sh is the only place that starts the agent
// CLI; everything it needs computed lives here, in node, behind three verbs:
//   session  the pinned model, the filled prompt (scheduled/prompts/session-{a,b}.md) and the
//            session's tool rules, NUL-separated: model \0 prompt \0 rule \0 rule \0 …
//   log      one schedule-log.jsonl line (slot = the latest weekday slot at or before startedAt; the run
//            the session worked on and the state it left it at, read from the profile's runs; trigger),
//            validated before it is appended; a not-due skip (and a repeated disabled skip of a logged
//            slot) goes to the profile's quiet fire log instead (SPEC-scheduler F2); prints
//            { exitCode, line, path, runDir }
//   field    dot-path values of the JSON on stdin, NUL-separated (for bash, which has no JSON parser)
// I/O edge: the profile, the prompts, the settings file, run.json files, the schedule log.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { latestSettings } from '../../../../../lib/schedule/settings.mjs'
import { readSettingsLines } from '../../../../../lib/schedule/settingsIo.mjs'
import { loadProfile, PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { logSlot } from '../schedule/gateRuns.mjs'
import { profileDefaults } from '../schedule/scheduleView.mjs'
import { appendFireLine, appendScheduleLine, readScheduleLines } from '../schedule/scheduleLogIo.mjs'
import { lineDestination, pickFields, renderPrompt, scheduleLine, sessionOutcome } from '../schedule/sessionPlan.mjs'
import { sessionTools } from '../schedule/sessionTools.mjs'
import { parseScheduledArgs } from './scheduledArgs.mjs'
import { profileRunFacts } from './scheduleDue.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const PROMPTS_DIR = join(HERE, '..', '..', '..', 'scheduled', 'prompts')

const readAll = async (stream) => {
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

const defaults = (deps) => ({
  env: process.env, profilesDir: PROFILES_DIR, promptsDir: PROMPTS_DIR, readStdin: () => readAll(process.stdin),
  write: (s) => process.stdout.write(s), writeErr: (s) => process.stderr.write(s), ...deps,
})

const fail = (d, errors) => {
  d.writeErr(`scheduled.mjs: ${errors.join('; ')}\n`)
  return 1
}

const nul = (values) => values.map((v) => `${v}\0`).join('')

const session = async (d, a, dataRoot) => {
  const loaded = await loadProfile(a.profile, d.profilesDir)
  if (!loaded.ok) return fail(d, loaded.errors)
  const template = await readFile(join(d.promptsDir, `session-${a.session.toLowerCase()}.md`), 'utf8')
  const vars = { PROFILE: a.profile, DATA_ROOT: dataRoot, ...(a.session === 'A' ? { OPEN_RUN: a.openRun } : { RUN_DIR: a.runDir }) }
  const prompt = renderPrompt(template, vars)
  d.write(nul([loaded.profile.schedule.model, prompt, ...sessionTools(loaded.profile, a.session, dataRoot)]))
  return 0
}

const settingsOf = async (dataRoot, profile) => {
  const read = await readSettingsLines(dataRoot)
  return latestSettings(read.ok ? read.lines : [], profile.id, profileDefaults(profile))
}

// The run the session worked on ({ runId, state, reason? }) and its folder (for session B), or none.
const outcomeOf = async (a, dataRoot) => {
  if (a.skip) return { outcome: { runId: null, state: 'skipped' }, runDir: null }
  const [after] = await profileRunFacts(dataRoot, a.profile)
  const outcome = sessionOutcome({ beforeRunId: a.beforeRunId ?? null, openRunId: a.openRunId ?? null, after: after ?? null })
  return { outcome, runDir: outcome.runId === null ? null : after.runDir }
}

const log = async (d, a, dataRoot) => {
  const loaded = await loadProfile(a.profile, d.profilesDir)
  if (!loaded.ok) return fail(d, loaded.errors)
  const settings = await settingsOf(dataRoot, loaded.profile)
  const startedMs = Date.parse(a.startedAt)
  const slot = Number.isNaN(startedMs) ? null : (logSlot(settings, loaded.profile.timeZone, startedMs) ?? a.startedAt)
  const { outcome, runDir } = await outcomeOf(a, dataRoot)
  const line = scheduleLine({
    slot, profile: a.profile, session: a.session === 'none' ? null : a.session, startedAt: a.startedAt, endedAt: a.endedAt,
    exitCode: a.exitCode, ...outcome, reason: a.reason ?? outcome.reason, trigger: a.trigger,
  })
  const quiet = lineDestination(line, a.skip ? await readScheduleLines(dataRoot) : []) === 'fires'
  const written = await (quiet ? appendFireLine : appendScheduleLine)(dataRoot, line)
  if (!written.ok) {
    d.write(`${JSON.stringify({ exitCode: 1, error: 'INVALID_SCHEDULE_LINE', errors: written.errors, line })}\n`)
    return 1
  }
  d.write(`${JSON.stringify({ exitCode: 0, line, path: written.path, runDir })}\n`)
  return 0
}

const field = async (d, a) => {
  try {
    d.write(nul(pickFields(JSON.parse(await d.readStdin()), a.paths)))
    return 0
  } catch (error) {
    return fail(d, [`stdin is not JSON (${error.message})`])
  }
}

const VERBS = Object.freeze({ session, log, field })

export const scheduledMain = async (argv, deps = {}) => {
  const d = defaults(deps)
  const parsed = parseScheduledArgs(argv)
  if (!parsed.ok) return fail(d, parsed.errors)
  const dataRoot = resolveMainRepoRoot({ cwd: HERE, env: d.env })
  return VERBS[parsed.verb](d, parsed.args, dataRoot)
}
