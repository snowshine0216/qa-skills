// Auth IO boundary: log in once, return a shared session reused by all workers.
// Token is read from the response header (never assumed to equal a cookie).

const cookieHeaderFrom = (headers) => {
  const setCookies = headers.getSetCookie ? headers.getSetCookie() : []
  return setCookies.map((c) => c.split(';')[0].trim()).join('; ')
}

export const login = async (baseUrl, loginPath, creds, fetchImpl = fetch) => {
  const res = await fetchImpl(`${baseUrl}${loginPath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: creds.user, password: creds.pass, loginMode: 1 }),
  })
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`login failed: HTTP ${res.status}`)
  }
  const token = res.headers.get('x-mstr-authtoken')
  if (!token) throw new Error('login succeeded but no X-MSTR-AuthToken in response')
  return { token, cookieHeader: cookieHeaderFrom(res.headers) }
}
