export function analyzeAttempt(task) {
  return Number(task?.analyze_attempt) || 0
}

export function withAnalyzeAttempt(task, attempt) {
  return { ...task, analyze_attempt: attempt }
}

export function featureOf(parsed, task) {
  return String(parsed?.feature || task?.feature || '').trim()
}

export function requestTextOf(parsed, task) {
  const direct = parsed?.requestText ?? task?.raw_user_request_text
  if (direct == null) return ''
  return String(direct)
}

export function qaPlanPathOf(parsed, task) {
  return String(task?.qa_plan || parsed?.qaPlan || '')
}

export function checkoutRootOf(checkoutRoot) {
  return String(checkoutRoot ?? '')
}
