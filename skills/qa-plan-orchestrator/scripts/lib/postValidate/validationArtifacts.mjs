// Batch-8 extraction from runPhase.mjs (postValidate service, step 1 of N):
// the on-disk artifact writers runValidations composes at halt time, split
// from validationRunner.mjs purely to keep both modules under the 200-line
// limit. Moved verbatim, no behavior change.
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export async function writeValidatorFeedbackArtifact({ runDir, phaseId, featureId, failures }) {
  // The agent reads this on the next --resume attempt; the path is referenced
  // from phase 4a / phase 4b prompts.
  const safeFeatureId = featureId || 'unknown'
  const contextDir = join(runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  const path = join(contextDir, `validator_feedback_${phaseId}_${safeFeatureId}.md`)
  const body = [
    `# Validator feedback — ${phaseId} (${safeFeatureId})`,
    '',
    `Last attempt failed the post-validation pass at \`${new Date().toISOString()}\`. Read each failure below and fix it before the next attempt.`,
    '',
    '## Failures',
    '',
    ...failures.map((failure) => `- ${failure}`),
    '',
  ].join('\n')
  await writeFile(path, body, 'utf8')
  return path
}

export async function writeHaltArtifact({ runDir, phaseId, structuredHalt }) {
  const path = join(runDir, `halt_${phaseId}.md`)
  await writeFile(path, `# Halt — ${phaseId}\n\n\`\`\`\n${structuredHalt}\n\`\`\`\n`, 'utf8')
  return path
}

export async function writePostValidationRecord(runDir, phaseId, validators) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  await writeFile(
    join(evalDir, `${phaseId}_post_validation.json`),
    JSON.stringify({ ok: validators.every((v) => v.ok), validators }, null, 2) + '\n',
    'utf8',
  )
}
