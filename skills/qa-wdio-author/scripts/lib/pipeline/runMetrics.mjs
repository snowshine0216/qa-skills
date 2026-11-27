// The runDriver's task-metrics effects (SPEC-author-metrics "When", "Human effort"). I/O, called by runSkill.
// recordAnswerEffort: a resume with --human-minutes appends one qa-human-effort/v1 entry for the stop it
// answers (metrics/answerEffort.mjs), before the run is driven on; → a usage problem, or null.
// writeRunRecord: after the end stamp, on every exit path, writes or rewrites the wdio_author_run record.
// Best effort: a problem is one METRICS_WARNING line through `warn`; it never throws and never changes
// the run's exit code.
import { appendEffort } from '../../../../../lib/task-metrics/effortIo.mjs'
import { projectsDirOf } from '../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { answerEffortOf } from '../metrics/answerEffort.mjs'
import { writeAuthorRunMetrics } from '../metrics/writeIo.mjs'

const messageOf = (err) => (err instanceof Error ? err.message : String(err))

/** The default warn: one line on stderr. */
export const warnLine = (line) => { process.stderr.write(`${line}\n`) }

/** → null when no entry is due or it was appended; else the usage problem text. */
export function recordAnswerEffort({ runDir, runId, parsed, task, now = new Date() }) {
  const { entry, errors } = answerEffortOf({ parsed, task, feature: parsed.feature, runId, at: now.toISOString() })
  if (errors.length) return errors.join('; ')
  if (!entry) return null
  try {
    appendEffort(runDir, entry)
    return null
  } catch (err) {
    return `--human-minutes not recorded: ${messageOf(err)}`
  }
}

const warningOf = (result) => [result.warning, ...(result.warnings ?? [])].filter(Boolean).join('; ')

/** Writes the run's record; a problem becomes one warning line. Never throws. */
export async function writeRunRecord({ runDir, env = process.env, warn = warnLine, now = new Date() }) {
  if (!runDir) return
  try {
    const warning = warningOf(await writeAuthorRunMetrics({ runDir, now, projectsDir: projectsDirOf(env) }))
    if (warning) warn(`METRICS_WARNING: ${warning}`)
  } catch {
    // A warn that throws must not reach the run's exit path.
  }
}
