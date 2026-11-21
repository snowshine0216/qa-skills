// F1g (SPEC-hand-check "Clarified in F1x"): `hand` preflights that the run's hand/ folder, where the
// agent saves screenshots, step logs and REPRO.md, is inside playwright-cli's allowed roots. Pure.
// playwright-cli writes a file only under the cwd its session starts in or <cwd>/.playwright-cli
// (playwright-core `checkFile`: a lexical check of the resolved path, "File access denied: … is
// outside allowed roots"). The hand agent runs playwright-cli in the session's cwd (the checkout its
// relative `bash skills/automation-review/scripts/…` commands need), the cwd `run.sh hand` runs in.
// Live 2026-11-20: a data root under /private/tmp, outside the cwd, made every screenshot fail.
import { join, resolve, sep } from 'node:path'
import { HAND_DIR } from './manifest.mjs'

export const HAND_ROOT_ERROR = 'HAND_ROOT_OUTSIDE_CWD'

/** Pure: `path` is `root` or below it (lexical, both absolute). */
export const isInside = (root, path) => path === root || path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)

/** Pure: the directories playwright-cli writes under for a session started in `cwd`. */
export const allowedRoots = (cwd) => [cwd, join(cwd, '.playwright-cli')]

/**
 * Pure: null when the hand folder of `runDir` is inside the cwd, else the exit-1 refusal body.
 * @param {{ runDir: string, cwd: string }} where
 */
export const handRootRefusal = ({ runDir, cwd }) => {
  const root = resolve(cwd)
  const handDir = resolve(root, runDir, HAND_DIR)
  if (isInside(root, handDir)) return null
  return {
    exitCode: 1,
    error: HAND_ROOT_ERROR,
    message: `the run's hand folder ${handDir} is outside playwright-cli's allowed roots (${allowedRoots(root).join(', ')}): playwright-cli writes screenshots only under the cwd its session starts in. Run hand from a checkout that contains the data root (production: the primary checkout), or set QA_SKILLS_MAIN_ROOT to a data root inside this cwd. Nothing was written.`,
    handDir,
    allowedRoots: allowedRoots(root),
  }
}
