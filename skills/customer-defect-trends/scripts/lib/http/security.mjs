import { CSP, JSON_TYPE, MAX_BODY_BYTES, NOSNIFF } from './constants.mjs'

export function securityHeaders() {
  return Object.freeze({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': NOSNIFF,
    'Content-Type': `${JSON_TYPE}; charset=utf-8`,
  })
}

export function hasJsonContentType(value) {
  return String(value ?? '').split(';')[0].trim().toLowerCase() === JSON_TYPE
}

export function isSameOrigin(origin, host) {
  if (!origin) return true
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export function writeJson(response, status, body) {
  response.writeHead(status, securityHeaders())
  response.end(`${JSON.stringify(body)}\n`)
}

export function writeError(response, status, error) {
  writeJson(response, status, { error })
}

export function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let settled = false
    const fail = (status, error) => {
      if (settled) return
      settled = true
      reject(Object.assign(new Error(error), { status, error }))
    }
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        request.resume()
        fail(413, 'payload_too_large')
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      if (settled) return
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
        settled = true
      } catch {
        fail(400, 'invalid_json')
      }
    })
    request.on('error', (error) => {
      if (!settled) reject(error)
    })
  })
}
