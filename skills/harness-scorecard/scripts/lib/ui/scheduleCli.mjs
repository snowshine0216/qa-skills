// I/O edge to the automation-review schedule CLI (the one writer of schedule-settings.jsonl and of
// the LaunchAgent): `node <automation-review run.mjs> schedule <argv>` through execFile with an
// argument array (no shell), a timeout and QA_SKILLS_MAIN_ROOT set to the scorecard's data root, so
// both skills read and write the same files. It never starts a review run: only status and set.
import { execFile } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILLS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
export const AREVIEW_RUN = resolve(SKILLS, 'automation-review', 'scripts', 'run.mjs')
export const AREVIEW_PROFILES = resolve(SKILLS, 'automation-review', 'profiles')
export const SCHEDULE_TIMEOUT_MS = 20_000
const MAX_BUFFER = 1024 * 1024

/** Pure: execFile's error and stdout → { ok: true, body } (the CLI's JSON line, any exit code) | { ok: false, error }. */
export const parseCliOutput = (error, stdout) => {
  if (error?.killed) return { ok: false, error: 'SCHEDULE_CLI_TIMEOUT' }
  try {
    const body = JSON.parse(String(stdout ?? '').split('\n')[0])
    return body !== null && typeof body === 'object' ? { ok: true, body } : { ok: false, error: 'SCHEDULE_CLI_FAILED' }
  } catch {
    return { ok: false, error: 'SCHEDULE_CLI_FAILED' }
  }
}

/** → (argv) => Promise<{ ok: true, body } | { ok: false, error }>. execFileImpl is injectable for tests. */
export const createScheduleRunner = ({ root, env = process.env, execFileImpl = execFile, node = process.execPath, script = AREVIEW_RUN, timeout = SCHEDULE_TIMEOUT_MS }) =>
  (argv) => new Promise((done) => {
    const options = { env: { ...env, QA_SKILLS_MAIN_ROOT: root }, timeout, maxBuffer: MAX_BUFFER, shell: false }
    execFileImpl(node, [script, 'schedule', ...argv], options, (error, stdout) => done(parseCliOutput(error, stdout)))
  })

/** The automation-review profile names (profiles/*.json), sorted. */
export const listScheduleProfiles = (dir = AREVIEW_PROFILES) =>
  readdirSync(dir).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length)).sort()
