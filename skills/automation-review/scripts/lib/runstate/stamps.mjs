// When a run is stamped (SPEC-review-run "Measurement"; the stamp CLI keeps one file per session):
//   start            `run`, as soon as the run folder exists
//   start if new     `resume` in a session that has no stamp in this run yet
//   end              whenever a command leaves the run at `handed-off` (`run` or `resume`)
//   hand stage       `hand` start, `hand-resume` start if new and end at `re-rendered`, under the
//                    skill name automation-review-hand (the `skill` argument; T17/T18)
//   file / fix       `file` around its Jira work (automation-review-file); the fix chain verbs under
//                    automation-review-fix (stampAround / stampEndAfter; the end also follows a throw)
// Every helper returns run warnings (strings), never throws: a stamp never fails a run.
import { join } from 'node:path'
import { SKILL } from '../io/stampIo.mjs'
import { readJsonOrNull } from './runFiles.mjs'
import { writeJsonAtomic } from './runFolder.mjs'
import { addErrors } from './state.mjs'

const call = async (phase, fn) => {
  try {
    const out = await fn()
    return out?.ok ? [] : [out?.warning ?? `stamp ${phase}: failed`]
  } catch (error) {
    return [`stamp ${phase}: ${error.message}`]
  }
}

export const stampStart = (stampIo, runDir, skill = SKILL) => call('start', () => stampIo.stamp({ skill, runDir, phase: 'start' }))

export const stampEnd = (stampIo, runDir, skill = SKILL) => call('end', () => stampIo.stamp({ skill, runDir, phase: 'end' }))

export const stampStartIfNewSession = async (stampIo, runDir, skill = SKILL) => {
  try {
    if (stampIo.hasSessionStamp(runDir, skill)) return []
  } catch (error) {
    return [`stamp start: ${error.message}`]
  }
  return stampStart(stampIo, runDir, skill)
}

/** End stamp after the work, also when it throws (rethrown); { value, warnings }. */
export const stampEndAfter = async (stampIo, runDir, skill, work) => {
  try {
    const value = await work()
    return { value, warnings: await stampEnd(stampIo, runDir, skill) }
  } catch (error) {
    await stampEnd(stampIo, runDir, skill)
    throw error
  }
}

/** Start stamp, the work, end stamp (also when the work throws); { value, warnings }. */
export const stampAround = async (stampIo, runDir, skill, work) => {
  const started = await stampStart(stampIo, runDir, skill)
  const out = await stampEndAfter(stampIo, runDir, skill, work)
  return { value: out.value, warnings: [...started, ...out.warnings] }
}

/** Add warnings to the saved run.json (a no-op without warnings or without a readable run.json). */
export const saveWarnings = async (runDir, warnings) => {
  if (warnings.length === 0) return
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (run) await writeJsonAtomic(join(runDir, 'run.json'), addErrors(run, warnings))
}

/** End stamp for a command that left the run at `handed-off` (a no-op resume is not stamped); warnings saved. */
export const stampEndIfHandedOff = async (stampIo, runDir, body) => {
  if (body.state !== 'handed-off' || body.noop) return []
  const warnings = await stampEnd(stampIo, runDir)
  await saveWarnings(runDir, warnings)
  return warnings
}

/** The command line with its stamp warnings (none → unchanged). */
export const withWarnings = (body, warnings) => (warnings.length > 0 ? { ...body, warnings: [...(body.warnings ?? []), ...warnings] } : body)
