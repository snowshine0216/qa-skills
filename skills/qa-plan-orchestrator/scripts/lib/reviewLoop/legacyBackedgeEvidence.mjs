import { extractDisposition } from '../postValidate/reviewDispositionParsing.mjs'

const PHASE5A_DISPOSITION_HEADINGS = ['## Verdict After Refactor', '## Final Disposition']
const PHASE5B_DISPOSITION_HEADINGS = ['## Final Disposition']

export function legacyShapeKind(task) {
  const commonShape = task?.return_to_phase === 'phase5a' && Number(task?.phase5a_round) === 5
  if (!commonShape) return null
  if (task?.current_phase === 'phase_5b_checkpoint_refactor' && Number(task?.phase5b_round) >= 1) {
    return 'pre_backedge'
  }
  if (task?.current_phase === 'phase_5a_review_refactor' && Number(task?.phase5b_round) === 0 &&
    Number(task?.phase5b_attempts) === 1 && task?.latest_draft_phase === 'phase5a') {
    return 'post_backedge'
  }
  return null
}

function validDispatchReceipt(dispatchReceipt, reviewOutput) {
  if (!dispatchReceipt) return false
  try {
    const receipt = JSON.parse(dispatchReceipt.content)
    return receipt?.schema_version === 1 && receipt?.agent_id === 'phase5b' &&
      receipt?.agent_type === 'qa-reviewer' && receipt?.output_path === reviewOutput.path
  } catch {
    return false
  }
}

function isPhase5aReviewer(row) {
  return row?.stage === 'phase5a' && (
    row?.kind === 'llm' ||
    row?.kind === 'dispatch' ||
    row?.agent_name === 'qa-reviewer'
  )
}

function validPostBackedgeTrace(trace) {
  if (!trace?.content) return false
  let rows
  try { rows = trace.content.trim().split('\n').filter(Boolean).map(JSON.parse) } catch { return false }
  const phase5aAccepted = rows.findIndex(row => row?.kind === 'stage' && row?.stage === 'phase5a' &&
    Number(row?.attempt) === 5 && row?.lifecycle === 'close')
  const phase5bEntered = rows.findIndex((row, index) => index > phase5aAccepted &&
    row?.kind === 'stage' && row?.stage === 'phase5b' && Number(row?.attempt) === 1 && row?.lifecycle === 'open')
  const guardrail = rows.findIndex((row, index) => index > phase5bEntered &&
    row?.kind === 'stage' && row?.stage === 'phase5a' && Number(row?.attempt) === 6 &&
    row?.lifecycle === 'fail' && /exceeded max attempts \(5\)/i.test(row?.error ?? ''))
  return phase5aAccepted >= 0 && phase5bEntered > phase5aAccepted && guardrail > phase5bEntered &&
    !rows.slice(phase5bEntered + 1, guardrail).some(isPhase5aReviewer)
}

export function legacyEvidence({ phase5aDraft, phase5aDelta, phase5bAudit, phase5bDelta, phase5bReviewOutput, phase5bDispatchReceipt, trace, shapeKind }) {
  const hasPostBackedgeLineage = shapeKind !== 'post_backedge' ||
    (phase5bReviewOutput.content.trim().length > 0 &&
      validDispatchReceipt(phase5bDispatchReceipt, phase5bReviewOutput) && validPostBackedgeTrace(trace))
  const phase5aDisposition = shapeKind === 'post_backedge' ? 'return phase5a' : 'accept'
  return {
    phase5aAccepted: extractDisposition(phase5aDelta.content, PHASE5A_DISPOSITION_HEADINGS) === phase5aDisposition,
    phase5bCheckpoint: phase5bAudit.content.trim().length > 0 &&
      extractDisposition(phase5bDelta.content, PHASE5B_DISPOSITION_HEADINGS) === 'return phase5a',
    lineageValid: phase5aDraft.content.trim().length > 0 && hasPostBackedgeLineage,
  }
}
