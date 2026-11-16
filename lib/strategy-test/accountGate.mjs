// lib/strategy-test/accountGate.mjs
// Pre-run gate: sign each test account in once, read its own session
// privileges, and reject any account that holds an ACL-bypass privilege.
// I/O lives in fetchSessionPrivileges; the rest is pure.
import { evaluateAccount } from './bypassPrivilege.mjs'

export function normalizeLibraryUrl(url) {
  return String(url).replace(/\/+$/, '').replace(/\/(app|api)$/, '')
}

function missingVars(prefix, env, defaultUrl) {
  const missing = []
  if (!env[`${prefix}_URL`] && !defaultUrl) missing.push(`${prefix}_URL (or --url)`)
  if (!env[`${prefix}_USER`]) missing.push(`${prefix}_USER`)
  if (!env[`${prefix}_PASS`]) missing.push(`${prefix}_PASS`)
  return missing
}

// Pure: credential prefixes → accounts. Errors name variables, never values.
export function resolveAccounts(prefixes, env, defaultUrl) {
  const errors = prefixes
    .map((prefix) => ({ prefix, missing: missingVars(prefix, env, defaultUrl) }))
    .filter(({ missing }) => missing.length > 0)
    .map(({ prefix, missing }) => `${prefix}: missing ${missing.join(', ')}`)
  const accounts = errors.length > 0 ? [] : prefixes.map((prefix) => ({
    prefix,
    url: normalizeLibraryUrl(env[`${prefix}_URL`] || defaultUrl),
    user: env[`${prefix}_USER`],
    pass: env[`${prefix}_PASS`],
  }))
  return { accounts, errors }
}

function cookieHeader(response) {
  const cookies = response.headers.getSetCookie?.() ?? []
  return cookies.map((c) => c.split(';')[0]).join('; ')
}

async function login(api, user, pass, fetchImpl) {
  const response = await fetchImpl(`${api}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: user, password: pass, loginMode: 1 }),
  })
  const token = response.headers.get('x-mstr-authtoken')
  if (response.status !== 204 || !token) throw new Error(`login failed: HTTP ${response.status}`)
  return { 'X-MSTR-AuthToken': token, Cookie: cookieHeader(response) }
}

// I/O: exactly one login attempt per account (MSTR locks an account after a
// few failures), then the account's own privileges, then logout.
export async function fetchSessionPrivileges({ url, user, pass, fetchImpl = fetch }) {
  const api = `${normalizeLibraryUrl(url)}/api`
  const headers = await login(api, user, pass, fetchImpl)
  try {
    const response = await fetchImpl(`${api}/sessions/privileges`, { headers })
    if (!response.ok) throw new Error(`privileges request failed: HTTP ${response.status}`)
    return await response.json()
  } finally {
    await fetchImpl(`${api}/auth/logout`, { method: 'POST', headers }).catch(() => {})
  }
}

// fetch() reports every network problem as "fetch failed"; the cause says which.
function describeError(error) {
  const cause = error.cause?.code ?? error.cause?.message
  return cause ? `${error.message} (${cause})` : error.message
}

async function gateOne(account, { projectId, fetchImpl }) {
  const base = { account: account.prefix, user: account.user, url: account.url }
  try {
    const sessionPrivileges = await fetchSessionPrivileges({ ...account, fetchImpl })
    return { ...base, ...evaluateAccount({ account: account.prefix, sessionPrivileges, projectId }) }
  } catch (error) {
    return { ...base, verdict: 'error', grants: [], error: describeError(error) }
  }
}

// Sequential on purpose: one session at a time per environment.
export async function runAccountGate({ accounts, projectId, fetchImpl = fetch }) {
  const results = []
  for (const account of accounts) {
    results.push(await gateOne(account, { projectId, fetchImpl }))
  }
  return results
}
