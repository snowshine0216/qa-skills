// Batch-8 extraction from runPhase.mjs (postValidate service, step 1 of N):
// the accumulating validator runner + its halt/feedback-artifact machinery.
// Moved verbatim, no behavior change. See scripts/test/postValidate/validationRunner.test.mjs
// for the byte-compatibility pin (formerly scripts/test/runPhase.structuredHalt.test.mjs).
import { readFile, rename, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { appendAdvisory, nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { resolvePhaseSpawnOutputFiles } from '../promptDrafting/phasePaths.mjs'
import { toSnakeCase } from '../reviewContracts/validatorLabels.mjs'
import { writeValidatorFeedbackArtifact, writeHaltArtifact, writePostValidationRecord } from './validationArtifacts.mjs'
import { recordValidationOutcome } from './validationTrace.mjs'
import { recordFailedStep } from '../trace/stepTrace.mjs'

/**
 * Pure: build a standardized halt block (QPO-14). The block format is
 *
 *   HALT_REASON: <reason>
 *   PHASE: <phaseId>
 *   EXPECTED_INPUT: <path>           (optional)
 *   EXPECTED_OUTPUT: <path + note>   (optional)
 *   NEXT_ACTION: <verb-led sentence>  (optional)
 *
 *   VALIDATOR_FAILURES:               (when failures.length > 0)
 *     - first failure
 *     - second failure
 *
 * Use this to throw structured halt errors and to write the on-disk halt
 * artifact (`halt_<phase>.md`). The format is stable for tooling to parse.
 */
export function formatStructuredHalt({ phaseId, reason, expectedInput, expectedOutput, nextAction, failures = [] } = {}) {
  const lines = [`HALT_REASON: ${reason || 'unknown'}`, `PHASE: ${phaseId || 'unknown'}`]
  if (expectedInput) lines.push(`EXPECTED_INPUT: ${expectedInput}`)
  if (expectedOutput) lines.push(`EXPECTED_OUTPUT: ${expectedOutput}`)
  if (nextAction) lines.push(`NEXT_ACTION: ${nextAction}`)
  const failureList = Array.isArray(failures) ? failures.filter((line) => String(line || '').trim().length > 0) : []
  if (failureList.length > 0) {
    lines.push('', 'VALIDATOR_FAILURES:')
    for (const failure of failureList) lines.push(`  - ${failure}`)
  }
  return lines.join('\n')
}

export async function safeReadTask(runDir) {
  try {
    return JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
  } catch {
    return null
  }
}

export async function safeReadFeatureId(runDir) {
  const task = await safeReadTask(runDir)
  return String(task?.feature_id || '').trim()
}

export const ARCHIVE_STEP = 'archive_rejected_round'

// I/O: archive each failed round output file to a `.rejected-<timestamp>` sibling.
// Removing the round-numbered agent output is what forces the next --resume to
// re-spawn (readExistingOutputIfReady no longer finds cached content) instead of
// re-validating the identical rejected content (Defect B). Best-effort per file.
//
// S4: still best-effort and still never masks the halt — but a failure here
// loses the round's evidence AND leaves the cached output for the resume to
// re-validate, and nothing said so. `context` is optional so the pre-S4
// two-argument call sites are unchanged.
export async function archiveFailedRoundOutputs(outputFiles, timestamp, context = {}) {
  const archived = []
  for (const outputFile of outputFiles) {
    if (!outputFile || !(await fileExists(outputFile))) continue
    const target = `${outputFile}.rejected-${timestamp}`
    try {
      await rename(outputFile, target)
      archived.push(target)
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

// I/O: write the round-feedback artifact that prependRoundFeedback consumes on
// the re-spawn (context/<phaseId>_round_feedback.md). Pairs with the output
// archival above so the re-spawned agent sees the prior failures instead of
// silently reproducing them (Defect B). This activates the previously-dead
// in-prompt "read validator feedback on the next attempt" path.
export async function writeRoundFeedbackArtifact({ runDir, phaseId, failures }) {
  const contextDir = join(runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  const path = join(contextDir, `${phaseId}_round_feedback.md`)
  const body = [
    `# Round feedback — ${phaseId}`,
    '',
    `The previous ${phaseId} round failed post-validation at \`${new Date().toISOString()}\`. Its output was archived (\`.rejected-*\`). Fix every item below on this round before writing your output.`,
    '',
    '## Failures',
    '',
    ...failures.map((failure) => `- ${failure}`),
    '',
  ].join('\n')
  await writeFile(path, body, 'utf8')
  return path
}

// Surfaces every check's warnings identically to assertValidation (console.log +
// optional advisory append). Split out of runValidations (batch-8) purely to
// bring it under the 50-line function limit — no behavior change.
function surfaceCheckWarnings(checks) {
  for (const { label, result, advisoryContext } of checks) {
    for (const warning of result.warnings || []) {
      console.log(`${label} advisory: ${warning}`)
      if (advisoryContext) {
        appendAdvisory(advisoryContext.run, advisoryContext.phaseId, label, warning)
      }
    }
  }
}

// QPO-13 / QPO-14: on a validation failure, write structured feedback artifacts
// the agent can read on the next --resume attempt, and throw a halt error
// formatted for operator readability (HALT_REASON / PHASE / NEXT_ACTION + the
// full failure list). Split out of runValidations (batch-8) purely to bring it
// under the 50-line function limit — no behavior change.
//
// Defect B — validation-failure repair protocol. The just-failed round's agent
// output is cached and would short-circuit the next --resume, re-validating the
// identical rejected content and burning attempts to the cap. Archive it (so the
// resume re-spawns) and write <phaseId>_round_feedback.md (so the re-spawn prompt
// carries the failures). Explicit failedOutputFile(s) override the resolved set
// (used by tests / callers that already know the path).
async function haltOnValidationFailure(phaseId, runDir, failedChecks, options) {
  const labelledFailures = failedChecks.flatMap(({ label, result }) =>
    (result.failures || []).map((failure) => `${label}: ${failure}`),
  )
  const task = await safeReadTask(runDir)
  const featureId = String(task?.feature_id || '').trim()

  const explicitOutputs = [options.failedOutputFile, ...(options.failedOutputFiles || [])].filter(Boolean)
  const outputFiles = explicitOutputs.length > 0
    ? explicitOutputs
    : (featureId ? resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task || {}) : [])
  const archived = await archiveFailedRoundOutputs(outputFiles, nowCompactTimestamp(), { runDir, phaseId })
  const roundFeedbackPath = await writeRoundFeedbackArtifact({ runDir, phaseId, failures: labelledFailures })

  const feedbackPath = await writeValidatorFeedbackArtifact({ runDir, phaseId, featureId, failures: labelledFailures })
  const nextAction = archived.length > 0
    ? `Read ${feedbackPath} (and ${roundFeedbackPath}) for the per-check failure list. The failed round output was archived (${archived.join(', ')}), so --resume will re-spawn — address every item on the next round.`
    : `Read ${feedbackPath} (and ${roundFeedbackPath}) for the per-check failure list, address every item, then re-run with --resume.`
  const structuredHalt = formatStructuredHalt({
    phaseId,
    reason: 'validation-failed',
    nextAction,
    failures: labelledFailures,
  })
  await writeHaltArtifact({ runDir, phaseId, structuredHalt })
  throw new Error(structuredHalt)
}

// Accumulating validator runner. Mirrors assertValidation semantics (prints
// warnings, throws first failure) but also writes a structured post-validation
// record under <runDir>/eval/<phaseId>_post_validation.json so the eval harness
// can seed round feedback.
export async function runValidations(phaseId, runDir, checks, options = {}) {
  const validators = checks.map(({ label, result }) => ({
    name: toSnakeCase(label),
    ok: Boolean(result.ok),
    failures: Array.isArray(result.failures) ? result.failures : [],
  }))
  surfaceCheckWarnings(checks)
  await writePostValidationRecord(runDir, phaseId, validators)
  // Before the halt, not after: haltOnValidationFailure throws, so a rejected
  // round would otherwise be the one round that never gets recorded.
  await recordValidationOutcome(runDir, phaseId, validators)
  const failedChecks = checks.filter(({ result }) => !result.ok)
  if (failedChecks.length === 0) return
  await haltOnValidationFailure(phaseId, runDir, failedChecks, options)
}

export function assertValidation(result, label, advisoryContext = null) {
  for (const warning of result.warnings || []) {
    console.log(`${label} advisory: ${warning}`)
    if (advisoryContext) {
      appendAdvisory(advisoryContext.run, advisoryContext.phaseId, label, warning)
    }
  }
  if (!result.ok) {
    throw new Error(`${label} validation failed: ${result.failures.join('; ')}`)
  }
}
