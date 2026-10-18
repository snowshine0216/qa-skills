// Short RCA body (AC30). Semantic prose is agent-supplied; code only validates
// and transports required fields without inventing cause or recovery.
const REQUIRED = ['symptom', 'impact', 'scope', 'cause', 'workaroundOrFix', 'verificationState',
  'residualRisk', 'nextAction', 'lesson']

export function assertSynthesis(synthesis) {
  if (!synthesis || REQUIRED.some(key => typeof synthesis[key] !== 'string' || !synthesis[key].trim())) {
    throw new Error('INVALID_REQUEST')
  }
  return synthesis
}

export function renderShortRca({ issueKey, episodeId, path, synthesis, verification, workaround }) {
  return [`# Short RCA for ${issueKey}`, '',
    `Episode: ${episodeId}`, `Path: ${path}`, '',
    '## Symptom / impact / scope', synthesis.symptom, synthesis.impact, synthesis.scope, '',
    '## Cause', synthesis.cause, '',
    '## Workaround / fix and verification', synthesis.workaroundOrFix, synthesis.verificationState, '',
    `Limitations: ${workaround?.limitations ?? 'none stated'}`,
    `Residual risk: ${synthesis.residualRisk}`, '',
    '## Next action / lesson', synthesis.nextAction, synthesis.lesson, '',
    '## Evidence', `workId: ${verification.workId}`, `revisionId: ${verification.revisionId}`,
    `digest: ${verification.digest}`,
    ...(synthesis.sourceLinks ?? []).map(link => `link: ${link}`), ''].join('\n')
}
