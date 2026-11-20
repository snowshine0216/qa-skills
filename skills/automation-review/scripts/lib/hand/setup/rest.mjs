// The Library REST calls the web-dossier helpers make (tests/wdio/api/authentication.js, logout.js,
// customApp/createCustomApp.js, deleteCustomApp.js), over an injected `fetch` (SPEC-hand-check F1
// shape (b)). The token and cookie stay inside the session object: never logged, never returned
// to the caller's output. Each call answers { ok, … } or { ok: false, status } in plain words.
const TIMEOUT_MS = 30_000
const GUID = /^[0-9A-F]{32}$/i

/** web-dossier urlParser: no query, fragment or app/config/… part, a trailing slash. */
export const apiBase = (baseUrl) => {
  const plain = String(baseUrl).split('?')[0].split('#')[0]
  const at = plain.indexOf('app/config/')
  const base = at >= 0 ? plain.slice(0, at) : plain
  return base.endsWith('/') ? base : `${base}/`
}

/** BasePage.openCustomAppById: new URL('app/config/' + id, baseUrl with a trailing slash). */
export const customAppUrl = (baseUrl, id) => new URL(`app/config/${id}`, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).toString()

const cookieOf = (headers) => (typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [])
  .map((c) => c.split(';')[0]).filter(Boolean).join('; ')

const call = async (fetch, what, url, init) => {
  try {
    return { res: await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), ...init }) }
  } catch {
    return { failure: { ok: false, status: what === 'login' ? 'host unreachable' : `${what} no answer` } }
  }
}

const authHeaders = (session, extra = {}) => ({ 'X-MSTR-AuthToken': session.token, Cookie: session.cookie, ...extra })

/** @param {{ baseUrl: string, fetch: Function }} deps */
export const libraryRest = ({ baseUrl, fetch }) => {
  const base = apiBase(baseUrl)
  return {
    login: async ({ user, password }) => {
      const body = new URLSearchParams({ loginMode: '1', username: user, password })
      const { res, failure } = await call(fetch, 'login', `${base}auth/login`, { method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest' }, body })
      if (failure) return failure
      if (res.status !== 204) return { ok: false, status: `login ${res.status}` }
      return { ok: true, session: { token: res.headers.get('x-mstr-authtoken') ?? '', cookie: cookieOf(res.headers) } }
    },
    logout: async (session) => {
      const { res } = await call(fetch, 'logout', `${base}logout`, { method: 'POST', headers: authHeaders(session), body: new URLSearchParams({ sessionId: session.token }) })
      return { ok: res?.status === 302 || res?.status === 303 }
    },
    createApp: async (session, body) => {
      const { res, failure } = await call(fetch, 'create', `${base}api/v2/applications`, { method: 'POST', headers: authHeaders(session, { 'Content-Type': 'application/json' }), body: JSON.stringify(body) })
      if (failure) return failure
      if (res.status !== 204) return { ok: false, status: `create ${res.status}` }
      const id = String(res.headers.get('location') ?? '').split('/').at(-1)
      return GUID.test(id) ? { ok: true, id } : { ok: false, status: 'create no id' }
    },
    deleteApp: async (session, id) => {
      if (!GUID.test(String(id))) return { ok: false, status: 'delete refused: not an app id' }
      const { res, failure } = await call(fetch, 'delete', `${base}api/objects/${id}?type=78`, { method: 'DELETE', headers: authHeaders(session, { 'Content-Type': 'application/json' }) })
      if (failure) return failure
      return res.status === 204 ? { ok: true } : { ok: false, status: `delete ${res.status}` }
    },
  }
}
