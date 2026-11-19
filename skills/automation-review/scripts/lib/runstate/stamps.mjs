// When a run is stamped (SPEC-review-run "Measurement"; the stamp CLI keeps one file per session):
//   start            `run`, as soon as the run folder exists
//   start if new     `resume` in a session that has no stamp in this run yet
//   end              whenever a command leaves the run at `handed-off` (`run` or `resume`)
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

export const stampStart = (stampIo, runDir) => call('start', () => stampIo.stamp({ skill: SKILL, runDir, phase: 'start' }))

export const stampEnd = (stampIo, runDir) => call('end', () => stampIo.stamp({ skill: SKILL, runDir, phase: 'end' }))

export const stampStartIfNewSession = async (stampIo, runDir) => {
  try {
    if (stampIo.hasSessionStamp(runDir)) return []
  } catch (error) {
    return [`stamp start: ${error.message}`]
  }
  return stampStart(stampIo, runDir)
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
