// Rejected-round archival, and the trace records that keep it honest.
//
// Split out of validationRunner.mjs (module size ratchet): "move the failed
// round's output aside so --resume re-spawns" is a distinct concern from "decide
// whether this round passed".
import { rename } from 'node:fs/promises'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { recordFailedStep } from '../trace/stepTrace.mjs'
import { recordRelocation } from '../trace/relocationTrace.mjs'

export const ARCHIVE_STEP = 'archive_rejected_round'

// I/O: archive each failed round output file to a `.rejected-<timestamp>` sibling.
// Removing the round-numbered agent output is what forces the next --resume to
// re-spawn (readExistingOutputIfReady no longer finds cached content) instead of
// re-validating the identical rejected content (Defect B). Best-effort per file.
//
// S4: still best-effort and still never masks the halt — but a failure here
// loses the round's evidence AND leaves the cached output for the resume to
// re-validate, and nothing said so.
//
// The archival also RE-DECLARES the moved path. A phase declares this file as an
// output; renaming it makes the declaration false, and the completeness gate
// correctly reported that as missing_declared_artifact — on every rejected round,
// forever (two of them in the 2026-07-27 pilot, both for archives that worked).
// Recording the relocation is what lets a generic gate tell a move from a loss
// without learning this skill's `.rejected-<ts>` filename convention.
export async function archiveFailedRoundOutputs(outputFiles, timestamp, context = {}) {
  const archived = []
  for (const outputFile of outputFiles) {
    if (!outputFile || !(await fileExists(outputFile))) continue
    const target = `${outputFile}.rejected-${timestamp}`
    try {
      await rename(outputFile, target)
      archived.push(target)
      await recordRelocation(context.runDir, context.phaseId, outputFile, target)
    } catch (error) {
      if (context.runDir) {
        await recordFailedStep(context.runDir, {
          phaseId: context.phaseId,
          name: ARCHIVE_STEP,
          error,
          context: `rejected-round output NOT archived, so --resume will re-validate it: ${outputFile}`,
        })
      }
    }
  }
  return archived
}

