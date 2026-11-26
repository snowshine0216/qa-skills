// The metrics part of `pilot check` (SPEC-verify-metrics V3): read the pilot session's usage with each
// subagent's sampled-key names, build the records (pilotMetrics.mjs), write them to <PILOT_DIR>/metrics/
// through lib/task-metrics. Never throws: problems are warning text. Writes nothing to Jira.
//   deps: loadSession(dir, { names }) (loadSessionUsage), isFile(path), readText(path), skillMdPath,
//         writeTaskMetrics(dir, record), now()
import { basename, join } from 'node:path'
import { harnessVersionOf } from '../verify/taskMetrics.mjs'
import { assessmentRecords } from './pilotMetrics.mjs'
import { ASSESSMENTS_FILE, SAMPLE_FILE, SUMMARY_FILE } from './pilotDir.mjs'

const describe = (err) => (err instanceof Error ? err.message : String(err))

const harnessOf = (deps) => {
  try {
    return harnessVersionOf(deps.readText(deps.skillMdPath))
  } catch {
    return harnessVersionOf('')
  }
}

const recordsOf = async (dir, entries, deps) => {
  const has = (rel) => deps.isFile(join(dir, rel))
  return assessmentRecords({
    session: await deps.loadSession(dir, { names: entries.map((e) => e.key) }), entries, pilotName: basename(dir),
    harnessVersion: harnessOf(deps), recordedAt: deps.now().toISOString(),
    evidenceOf: (key) => [ASSESSMENTS_FILE, SUMMARY_FILE, `assess/${key}.json`].filter(has),
    batchEvidence: [SAMPLE_FILE, SUMMARY_FILE].filter(has),
  })
}

/** entries: the validated assessments in sample order → warning text ('' when every record is written). */
export const writePilotMetrics = async (dir, entries, deps) => {
  try {
    const { records, batch } = await recordsOf(dir, entries, deps)
    ;[...records, batch].forEach((record) => deps.writeTaskMetrics(dir, record))
    return ''
  } catch (err) {
    return `defect-verify warning: pilot metrics not written: ${describe(err)}\n`
  }
}
