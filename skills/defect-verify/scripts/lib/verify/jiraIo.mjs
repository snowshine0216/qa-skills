// I/O edge for Jira: bounded child processes (the jira-cli scripts) and the transitions REST call.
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

const transitionsUrl = (base, key) => `${String(base).replace(/\/+$/, '')}/rest/api/3/issue/${encodeURIComponent(key)}/transitions`

const basicAuth = (env) => 'Basic ' + Buffer.from(`${env.JIRA_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64')

const request = async (fetchImpl, url, init, ms) => {
  try {
    return await fetchImpl(url, init)
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw timedOut(ms)
    throw e
  }
}

// GET /rest/api/3/issue/<KEY>/transitions -> the `.transitions` array.
export const fetchTransitions = async (key, env, { fetchImpl = globalThis.fetch } = {}) => {
  requireEnv(env, ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN'])
  const ms = jiraTimeoutMs(env)
  const init = {
    method: 'GET',
    headers: { Authorization: basicAuth(env), Accept: 'application/json' },
    signal: AbortSignal.timeout(ms),
  }
  const res = await request(fetchImpl, transitionsUrl(env.JIRA_BASE_URL, key), init, ms)
  if (!res.ok) throw new Error(`transitions for ${key}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`)
  const body = await res.json()
  return Array.isArray(body?.transitions) ? body.transitions : []
}
