import { EvaluationError } from './evaluationErrors.mjs'

export const MUTATION_BODY_LIMIT = 64 * 1024
export const EVALUATION_DRAFT_BODY_LIMIT = 1024 * 1024

const tooLarge = limitBytes => new EvaluationError(
  'REQUEST_BODY_TOO_LARGE', `Request body exceeds ${limitBytes} bytes`,
  { statusCode: 413, details: { limit_bytes: limitBytes } },
)

const invalidJson = evaluation => evaluation
  ? new EvaluationError('INVALID_EVALUATION_INPUT', 'Evaluation draft body must be valid JSON', { statusCode: 400 })
  : new Error('Request body must be valid JSON')

export const readMutationBody = (request, { limitBytes = MUTATION_BODY_LIMIT, evaluation = false } = {}) => new Promise((resolve, reject) => {
  const chunks = []
  let bytes = 0
  let overflow = false
  request.on('data', (chunk) => {
    if (overflow) return
    const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += value.byteLength
    if (bytes > limitBytes) { overflow = true; chunks.length = 0; return }
    chunks.push(value)
  })
  request.on('end', () => {
    if (overflow) return reject(tooLarge(limitBytes))
    const body = Buffer.concat(chunks).toString('utf8')
    try { resolve(body ? JSON.parse(body) : {}) } catch { reject(invalidJson(evaluation)) }
  })
  request.on('error', reject)
})
