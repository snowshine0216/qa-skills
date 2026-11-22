// The Library REST calls the web-dossier helpers make (tests/wdio/api/authentication.js, logout.js,
// customApp/createCustomApp.js, deleteCustomApp.js, objectManagement/ownedObjectRest.js copyObject /
// deleteObject), over an injected `fetch` (SPEC-hand-check F1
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

const isType = (v) => Number.isInteger(v) && v > 0
const areIds = (...ids) => ids.every((id) => GUID.test(String(id)))

const idOfBody = async (res) => {
  try {
    const id = JSON.parse(await res.text())?.id
    return GUID.test(String(id)) ? String(id) : null
  } catch {
    return null
  }
}

// ownedObjectRest.js copyObject / deleteObject at the failing commit (clarified 2026-11-22: runtime REST copies),
// under the copy's project. Ids that are not GUIDs and types that are not positive integers are refused unsent.
const objectCalls = (base, fetch) => ({
  copyObject: async (session, { sourceId, type, projectId, name, folderId }) => {
    if (!areIds(sourceId, projectId, folderId) || !isType(type)) return { ok: false, status: 'copy refused: not an object id' }
    const headers = authHeaders(session, { 'Content-Type': 'application/json', 'X-MSTR-ProjectID': projectId })
    const { res, failure } = await call(fetch, 'copy', `${base}api/objects/${sourceId}/copy?type=${type}`, { method: 'POST', headers, body: JSON.stringify({ name, folderId }) })
    if (failure) return failure
    if (res.status !== 200 && res.status !== 201) return { ok: false, status: `copy ${res.status}` }
    const id = await idOfBody(res)
    return id ? { ok: true, id } : { ok: false, status: 'copy no id' }
  },
  deleteObject: async (session, { id, type, projectId }) => {
    if (!areIds(id, projectId) || !isType(type)) return { ok: false, status: 'delete refused: not an object id' }
    const headers = authHeaders(session, { 'Content-Type': 'application/json', 'X-MSTR-ProjectID': projectId })
    const { res, failure } = await call(fetch, 'delete', `${base}api/objects/${id}?type=${type}`, { method: 'DELETE', headers })
    if (failure) return failure
    return res.status === 204 ? { ok: true } : { ok: false, status: `delete ${res.status}` }
  },
})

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
    ...objectCalls(base, fetch),
    deleteApp: async (session, id) => {
      if (!GUID.test(String(id))) return { ok: false, status: 'delete refused: not an app id' }
      const { res, failure } = await call(fetch, 'delete', `${base}api/objects/${id}?type=78`, { method: 'DELETE', headers: authHeaders(session, { 'Content-Type': 'application/json' }) })
      if (failure) return failure
      return res.status === 204 ? { ok: true } : { ok: false, status: `delete ${res.status}` }
    },
  }
}
