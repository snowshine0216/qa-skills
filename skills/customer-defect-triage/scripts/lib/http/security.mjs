import { CSP, JSON_TYPE, MAX_BODY_BYTES, NOSNIFF } from './constants.mjs'

export const securityHeaders = () => Object.freeze({
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': NOSNIFF,
  'Content-Type': `${JSON_TYPE}; charset=utf-8`,
})

export const hasJsonContentType = (value) =>
  String(value ?? '').split(';')[0].trim().toLowerCase() === JSON_TYPE

export const isSameOrigin = (origin, host) => {
  if (!origin) return true
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export const writeJson = (response, status, body) => {
  response.writeHead(status, securityHeaders())
  response.end(`${JSON.stringify(body)}\n`)
}

export const writeError = (response, status, error) => writeJson(response, status, { error })

export const readJsonBody = (request) => new Promise((resolve, reject) => {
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
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      settled = true
      resolve(body)
    } catch {
      fail(400, 'invalid_json')
    }
  })
  request.on('error', (error) => {
    if (!settled) reject(error)
  })
})
