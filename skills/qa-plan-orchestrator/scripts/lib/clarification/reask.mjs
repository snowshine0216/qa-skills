function clarificationReaskError(questionId) {
  const error = new Error(`Unknown clarification question id: ${questionId}`)
  error.name = 'ClarificationReaskError'
  error.code = 'UNKNOWN_QUESTION_ID'
  error.questionId = questionId
  return error
}

function cloneDecisions(decisions) {
  return JSON.parse(JSON.stringify(decisions ?? {}))
}

function reopenOne(item) {
  return {
    ...item,
    status: 'open',
    selected_choice_id: null,
  }
}

export function parseReaskIds(value) {
  if (value == null || value === '') return []
  return String(value).split(',').map((id) => id.trim()).filter(Boolean)
}

export function reopenClarificationQuestions(decisions, questionIds) {
  const ids = Array.isArray(questionIds) ? questionIds.filter(Boolean) : []
  const next = cloneDecisions(decisions)
  if (ids.length === 0) return next
  for (const questionId of ids) {
    if (!Object.prototype.hasOwnProperty.call(next, questionId)) {
      throw clarificationReaskError(questionId)
    }
  }
  return Object.fromEntries(
    Object.entries(next).map(([questionId, item]) => (
      ids.includes(questionId) ? [questionId, reopenOne(item)] : [questionId, item]
    )),
  )
}
