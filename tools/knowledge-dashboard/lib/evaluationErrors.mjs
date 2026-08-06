export class EvaluationError extends Error {
  constructor(code, message, { statusCode = 500, retryable = false, details = {} } = {}) {
    super(message)
    this.code = code
    this.statusCode = statusCode
    this.retryable = retryable
    this.details = details
  }
}

export const evaluationErrorEnvelope = error => Object.freeze({
  error: Object.freeze({
    code: error.code,
    message: error.message,
    retryable: error.retryable,
    details: error.details,
  }),
})

export const asEvaluationReadError = error => error instanceof EvaluationError
  ? error
  : new EvaluationError(
    'EVALUATION_CATALOG_READ_FAILED',
    'Unable to read governed evaluation cases',
    { details: { reason: error instanceof Error ? error.message : String(error) } },
  )
