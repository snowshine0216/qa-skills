// I/O edge for Jira: bounded child processes (the jira-cli scripts) and the read-only REST calls
// (transitions, the issue with expand=names for the owner verb, the comments and the current user for comment-today).
import { spawn } from 'node:child_process'

export const DEFAULT_JIRA_TIMEOUT_MS = 60000

// Pure: the per-call Jira timeout from DEFECT_VERIFY_JIRA_TIMEOUT_MS, else the default.
export const jiraTimeoutMs = (env) => {
  const raw = String(env?.DEFECT_VERIFY_JIRA_TIMEOUT_MS ?? '').trim()
  return /^[1-9]\d*$/.test(raw) ? Number(raw) : DEFAULT_JIRA_TIMEOUT_MS
}

const timedOut = (ms) => new Error(`timed out after ${ms} ms`)

// Runs a child with stdin closed (a `jira` command waiting on an open stdin never returns),
// kills it at the timeout, and resolves its stdout. A non-zero exit rejects with its stderr.
export const runBounded = (command, args, { timeoutMs, env }) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
    const out = []
    const err = []
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(timedOut(timeoutMs))
    }, timeoutMs)
    child.stdout.on('data', (d) => out.push(d))
    child.stderr.on('data', (d) => err.push(d))
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      const stderr = Buffer.concat(err).toString('utf8').trim()
      if (code === 0) return resolve(Buffer.concat(out).toString('utf8'))
      reject(new Error(stderr || `${command} exited with ${code ?? signal}`))
    })
  })

const requireEnv = (env, keys) => {
  const missing = keys.filter((k) => !env?.[k])
  if (missing.length) throw new Error(`missing Jira config: ${missing.join(', ')}`)
}

const apiBase = (base) => `${String(base).replace(/\/+$/, '')}/rest/api/3`

const issueUrl = (base, key) => `${apiBase(base)}/issue/${encodeURIComponent(key)}`

const basicAuth = (env) => 'Basic ' + Buffer.from(`${env.JIRA_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64')

const request = async (fetchImpl, url, init, ms) => {
  try {
    return await fetchImpl(url, init)
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw timedOut(ms)
    throw e
  }
}

// GET <url> with Basic auth and the Jira timeout -> the JSON body; `what` names a failure.
const getJson = async ({ url, what }, env, fetchImpl) => {
  requireEnv(env, ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN'])
  const ms = jiraTimeoutMs(env)
  const init = {
    method: 'GET',
    headers: { Authorization: basicAuth(env), Accept: 'application/json' },
    signal: AbortSignal.timeout(ms),
  }
  const res = await request(fetchImpl, url(env.JIRA_BASE_URL), init, ms)
  if (!res.ok) throw new Error(`${what}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`)
  return res.json()
}

// GET <issue url><suffix> -> the JSON body.
const getIssueJson = ({ key, suffix, what }, env, fetchImpl) =>
  getJson({ url: (base) => issueUrl(base, key) + suffix, what: `${what} for ${key}` }, env, fetchImpl)

// GET /rest/api/3/issue/<KEY>/transitions -> the `.transitions` array.
export const fetchTransitions = async (key, env, { fetchImpl = globalThis.fetch } = {}) => {
  const body = await getIssueJson({ key, suffix: '/transitions', what: 'transitions' }, env, fetchImpl)
  return Array.isArray(body?.transitions) ? body.transitions : []
}

// GET /rest/api/3/issue/<KEY>?expand=names -> the issue with its field id -> field name map (owner.mjs). Read-only.
export const fetchIssueWithNames = (key, env, { fetchImpl = globalThis.fetch } = {}) =>
  getIssueJson({ key, suffix: '?expand=names', what: 'issue' }, env, fetchImpl)

// GET /rest/api/3/issue/<KEY>/comment, newest first -> the `.comments` array (comment-today). Read-only.
export const fetchComments = async (key, env, { fetchImpl = globalThis.fetch } = {}) => {
  const body = await getIssueJson({ key, suffix: '/comment?orderBy=-created&maxResults=50', what: 'comments' }, env, fetchImpl)
  return Array.isArray(body?.comments) ? body.comments : []
}

// GET /rest/api/3/myself -> the current user ({ accountId, ... }). Read-only.
export const fetchMyself = (env, { fetchImpl = globalThis.fetch } = {}) =>
  getJson({ url: (base) => `${apiBase(base)}/myself`, what: 'myself' }, env, fetchImpl)
