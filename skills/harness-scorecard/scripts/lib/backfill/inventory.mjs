// I/O edge of the backfill inventory (design-backfill.md "Inventory"). Read-only. The runs are the stamps under
// output/ (readStamps: rtt-verify read as defect-verify, a bad stamp quarantined) grouped per (skill, run folder),
// a qa-wdio-fix-jobs --case folder skipped by path or by its plan's approval mode (isCaseRunDir). A Claude session
// has a transcript when locateSession finds it under the projects dir the skills use (projectsDirOf: env
// CLAUDE_PROJECTS_DIR, else ~/.claude/projects). Run folders of the five skills with no stamp are listed only:
// they were never costed and are never touched.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { locateSession } from '../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { isCaseRunDir } from '../../../../qa-wdio-fix-jobs/scripts/lib/metrics/writeIo.mjs'
import { readStamps } from '../readers/usage/stamps.mjs'
import { groupRuns } from './runs.mjs'

// Run folder shapes under output/: segments after the skill folder, '*' = any one folder.
const RUN_SHAPES = Object.freeze({
  'qa-test-plan': ['*'], 'qa-wdio-fix-jobs': ['*'], 'defect-verify': ['*', '*'],
  'qa-test-run': ['*', 'runs', '*'], 'qa-wdio-author': ['*', 'runs', '*'],
})

const dirsIn = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name).sort()
  } catch {
    return []
  }
}

const foldersOf = (outputRoot, prefix, shape) => {
  if (shape.length === 0) return [prefix]
  const [head, ...rest] = shape
  const names = head === '*' ? dirsIn(join(outputRoot, prefix)) : dirsIn(join(outputRoot, prefix)).filter((n) => n === head)
  return names.flatMap((name) => foldersOf(outputRoot, `${prefix}/${name}`, rest))
}

/** outputRoot, stamped runs → run folders of the five skills with no stamp, relative to output/. */
export const unstampedFolders = (outputRoot, runs) => {
  const stamped = new Set(runs.map((r) => r.runDir))
  return Object.entries(RUN_SHAPES)
    .flatMap(([skill, shape]) => foldersOf(outputRoot, skill, shape))
    .filter((dir) => !stamped.has(dir))
}

const transcriptsOf = (runs, projectsDir) => new Set(runs
  .flatMap((run) => run.sessions)
  .filter((s) => s.runtime === 'claude' && s.sessionId)
  .filter((s) => locateSession({ projectsDir, sessionId: s.sessionId }) !== null)
  .map((s) => `claude:${s.sessionId}`))

/** { outputRoot, projectsDir } → { runs, transcripts: Set<'claude:<id>'>, quarantine, unstamped }. */
export const readInventory = ({ outputRoot, projectsDir }) => {
  const { stamps, quarantine } = readStamps(outputRoot)
  const runs = groupRuns(stamps, { isCase: (runDir) => isCaseRunDir(join(outputRoot, runDir)) })
  return { runs, transcripts: transcriptsOf(runs, projectsDir), quarantine, unstamped: unstampedFolders(outputRoot, runs) }
}
