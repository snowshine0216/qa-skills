import { FINDING_JSON_EXAMPLE, REQUIRED_FINDING_FIELDS, validateFindingPayload } from './findingSchema.mjs'

export function lineColumnAt(text, position) {
  const source = typeof text === 'string' ? text : ''
  const safe = Number.isFinite(position) ? Math.max(0, Math.min(position, source.length)) : 0
  let line = 1
  let column = 1
  for (let i = 0; i < safe; i++) {
    if (source[i] === '\n') {
      line += 1
      column = 1
    } else {
      column += 1
    }
  }
  return { position: safe, line, column }
}

export function parserLocation(text, error) {
  const match = String(error?.message ?? '').match(
    /position\s+(\d+)(?:\s+\(line\s+(\d+)\s+column\s+(\d+)\))?/i,
  )
  if (!match) return lineColumnAt(text, 0)
  const position = Number(match[1])
  if (match[2] && match[3]) {
    return { position, line: Number(match[2]), column: Number(match[3]) }
  }
  return lineColumnAt(text, position)
}

export function malformedFindingJsonError(raw, error) {
  const { position, line, column } = parserLocation(raw, error)
  const err = new Error(
    `payload is not valid JSON at position ${position} (line ${line} column ${column})\n`
    + `Required fields: ${REQUIRED_FINDING_FIELDS.join(', ')}\n`
    + `Example:\n${JSON.stringify(FINDING_JSON_EXAMPLE, null, 2)}`,
  )
  err.code = 'MALFORMED_JSON'
  err.position = position
  err.line = line
  err.column = column
  return err
}

export function parseFindingJson(raw) {
  let payload
  try {
    payload = JSON.parse(raw)
  } catch (error) {
    throw malformedFindingJsonError(raw, error)
  }
  return validateFindingPayload(payload)
}
