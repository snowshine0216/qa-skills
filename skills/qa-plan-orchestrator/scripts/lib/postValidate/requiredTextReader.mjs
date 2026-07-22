// Batch-8 extraction from runPhase.mjs (postValidate service): the shared
// "read this artifact, or fail loud" primitive every postValidatePhaseN
// function and the exhaustive-4a/4c spawn functions use to load a draft or
// context artifact. Moved verbatim, no behavior change.
import { readFile } from 'node:fs/promises'
import { fileExists } from '../../../../../lib/json-io.mjs'

export async function readRequiredText(path) {
  if (!(await fileExists(path))) throw new Error(`Missing required file: ${path}`)
  return readFile(path, 'utf8')
}
