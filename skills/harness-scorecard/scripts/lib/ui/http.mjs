// The server's response and request-body helpers (I/O on one request), shared by its routes.

// Inline style attributes are used for bar widths, hence 'unsafe-inline' for styles only.
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

export const send = (res, status, body, type = 'application/json; charset=utf-8', extraHeaders = {}) => {
  res.writeHead(status, {
    'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'content-security-policy': CSP, 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', ...extraHeaders,
  })
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}

const MAX_BODY_BYTES = 16 * 1024

// → the parsed JSON body, or null (not JSON, or over 16 KiB).
export const readJson = (req) => new Promise((resolveBody) => {
  const chunks = []
  let size = 0
  req.on('data', (c) => { size += c.length; if (size <= MAX_BODY_BYTES) chunks.push(c) })
  req.on('end', () => { try { resolveBody(size > MAX_BODY_BYTES ? null : JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { resolveBody(null) } })
})
