import { relative } from 'node:path'
import { confinedPath } from '../execution-findings/validation.mjs'

// Static checks for explicit generated output paths, without traversing unrelated run artifacts.
export function assertEditedPlanOutputs(runDir, paths) {
  for (const path of paths) confinedPath(runDir, relative(runDir, path))
}
