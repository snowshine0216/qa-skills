// skills/library-language-users/scripts/lib/rest.mjs
//
// A "session" is { token, cookie }. MSTR REST requires BOTH the X-MSTR-AuthToken
// header AND the login session cookie (iSession/JSESSIONID) on every request — the
// token alone yields 401 "session has expired".
function apiBase(baseUrl) {
  return `${baseUrl}/api`
}

function authHeaders(session, extra = {}) {
  return { 'X-MSTR-AuthToken': session.token, Cookie: session.cookie, Accept: 'application/json', ...extra }
}

async function fail(prefix, res) {
  return new Error(`${prefix} failed: ${res.status} ${await res.text()}`)
}

export async function login(baseUrl, username, password) {
  const res = await fetch(`${apiBase(baseUrl)}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, loginMode: 1 }),
  })
  if (res.status !== 204 && !res.ok) throw await fail('login', res)
  const token = res.headers.get('X-MSTR-AuthToken')
  if (!token) throw new Error('Login succeeded but no X-MSTR-AuthToken header was returned')
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  return { token, cookie }
}

export async function listLanguages(baseUrl, session) {
  const res = await fetch(`${apiBase(baseUrl)}/languages`, { headers: authHeaders(session) })
  if (!res.ok) throw await fail('listLanguages', res)
  const data = await res.json()
  return Array.isArray(data) ? data : data.languages ?? []
}

export async function createLanguage(baseUrl, session, { baseLanguageLcid, name }) {
  const res = await fetch(`${apiBase(baseUrl)}/languages`, {
    method: 'POST',
    headers: authHeaders(session, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ baseLanguageLcid, name }),
  })
  if (!res.ok) throw await fail('createLanguage', res)
  return res.json()
}

export async function findUserByLogin(baseUrl, session, login) {
  const url = `${apiBase(baseUrl)}/users?abbreviationBegins=${encodeURIComponent(login)}&limit=100`
  const res = await fetch(url, { headers: authHeaders(session) })
  if (!res.ok) throw await fail('findUserByLogin', res)
  const data = await res.json()
  const arr = Array.isArray(data) ? data : data.users ?? []
  return arr.find((u) => u.abbreviation === login) ?? null
}

export async function getUserMemberships(baseUrl, session, userId) {
  const res = await fetch(`${apiBase(baseUrl)}/users/${userId}/memberships`, { headers: authHeaders(session) })
  if (!res.ok) throw await fail('getUserMemberships', res)
  const data = await res.json()
  const arr = Array.isArray(data) ? data : data.memberships ?? []
  return arr.map((g) => ({ id: g.id, name: g.name }))
}

export async function createUser(baseUrl, session, { username, fullName, password, memberships }) {
  // Email is NOT a create-body field — `defaultEmailAddress` is ignored here (and can't be
  // PATCHed/PUT afterward). The user's email is a Default Email *address*; set it separately
  // via createUserEmailAddress after the user exists.
  const res = await fetch(`${apiBase(baseUrl)}/users`, {
    method: 'POST',
    headers: authHeaders(session, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ username, fullName, password, memberships, enabled: true }),
  })
  if (!res.ok) throw await fail('createUser', res)
  return res.json()
}

// MSTR's built-in "Generic Email" device (stable system object). A user's email is stored
// as a Default Email address pointing at this device.
const GENERIC_EMAIL_DEVICE_ID = '1D2E6D168A7711D4BE8100B0D04B6F0B'

export async function createUserEmailAddress(baseUrl, session, userId, email) {
  const res = await fetch(`${apiBase(baseUrl)}/users/${userId}/addresses`, {
    method: 'POST',
    headers: authHeaders(session, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      name: 'Default Email',
      deliveryMode: 'EMAIL',
      deviceId: GENERIC_EMAIL_DEVICE_ID,
      value: email,
      isDefault: true,
    }),
  })
  if (!res.ok) throw await fail('createUserEmailAddress', res)
  return res.json()
}
