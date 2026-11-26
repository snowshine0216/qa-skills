// Jenkins I/O boundary: spawns `node skills/jenkins/scripts/jenkins.mjs --ci <ci> <verb> …`.
// The profile proxy goes into the CHILD env only (process.env is never touched).
// Read-only verbs: view-snapshot, console, status. Never curl.
// Build parameters can hold passwords: parentBuild keeps MSTR_PLATFORM_VERSION and drops every other one.
import { execFile } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { redactConsoleText } from '../adapters/wdio-jenkins/excerpt.mjs'
import { upstreamCauses } from '../../../../jenkins/scripts/lib/view-snapshot/viewSnapshot.mjs'

export const CONSOLE_CAP_BYTES = 20 * 1024 * 1024
export const CONSOLE_TAIL_BYTES = 5 * 1024 * 1024
const MAX_BUFFER = 512 * 1024 * 1024
const TIMEOUTS = Object.freeze({ 'view-snapshot': 60_000, console: 180_000, status: 60_000 })
const JENKINS_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../../../../jenkins/scripts/jenkins.mjs')

/** New env for a child process: parent env plus the proxy variables Node's env-proxy reads. */
export const childEnv = (parentEnv, proxy) => ({
  ...parentEnv,
  NODE_USE_ENV_PROXY: '1',
  HTTP_PROXY: proxy,
  HTTPS_PROXY: proxy,
  http_proxy: proxy,
  https_proxy: proxy,
})

const byteLength = (s) => Buffer.byteLength(s, 'utf8')

/** Over `cap` bytes: the head (cap − tail) and the last `tail` bytes, on whole lines, with a marker line. */
export const capConsole = (text, { cap = CONSOLE_CAP_BYTES, tail = CONSOLE_TAIL_BYTES } = {}) => {
  const buf = Buffer.from(text, 'utf8')
  if (buf.length <= cap) return text
  const headRaw = buf.subarray(0, cap - tail).toString('utf8')
  const head = headRaw.slice(0, Math.max(0, headRaw.lastIndexOf('\n')))
  const tailRaw = buf.subarray(buf.length - tail).toString('utf8')
  const end = tailRaw.slice(tailRaw.indexOf('\n') + 1)
  const omitted = buf.length - byteLength(head) - byteLength(end)
  return `${head}\n----- automation-review: console truncated, ${omitted} bytes omitted -----\n${end}`
}

export const PARENT_BUILD_TREE = 'number,building,timestamp,result,actions[parameters[name,value]]'
export const recentBuildsTree = (limit) =>
  `builds[number,building,result,timestamp,actions[causes[upstreamProject,upstreamBuild]]]{0,${limit}}`

const orNull = (value) => (value === undefined ? null : value)

// Only this parameter's value leaves the boundary; '' (an unset version) is null.
const platformVersionOf = (actions) => {
  const params = (Array.isArray(actions) ? actions : []).flatMap((a) => (Array.isArray(a?.parameters) ? a.parameters : []))
  const value = params.find((p) => p?.name === 'MSTR_PLATFORM_VERSION')?.value
  return typeof value === 'string' && value !== '' ? value : null
}

/** Pure: a parent build body → `{ number, building, timestamp, result, platformVersion }` and nothing else. */
export const toParentBuild = (b) => ({
  number: orNull(b?.number),
  building: b?.building === true,
  timestamp: orNull(b?.timestamp),
  result: orNull(b?.result),
  platformVersion: platformVersionOf(b?.actions),
})

/** Pure: a job `builds[...]` body → `[{ number, building, result, timestamp, causes }]`. */
export const toRecentBuilds = (body) =>
  (Array.isArray(body?.builds) ? body.builds : []).map((b) => ({
    number: orNull(b?.number),
    building: b?.building === true,
    result: orNull(b?.result),
    timestamp: orNull(b?.timestamp),
    causes: upstreamCauses(b?.actions),
  }))

const defaultRun = (args, options) => promisify(execFile)(process.execPath, [JENKINS_SCRIPT, ...args], options)

// jenkins.mjs prints { ok, status, url, error } (pretty JSON) on stderr for a non-ok HTTP response.
// Only the status is kept: the body can be a large HTML page.
const httpStatusOf = (stderr) => {
  const text = String(stderr ?? '')
  try {
    const status = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).status
    return Number.isInteger(status) ? status : null
  } catch {
    return null
  }
}

const isTimeout = (error) => Boolean(error.killed || error.signal)

// kind: 'discarded' (a console 404: Jenkins no longer has the build), 'http', 'timeout' or 'exit'.
const kindOf = (verb, error, httpStatus) => {
  if (isTimeout(error)) return 'timeout'
  if (httpStatus === null) return 'exit'
  return verb === 'console' && httpStatus === 404 ? 'discarded' : 'http'
}

const failureMessage = (label, error, httpStatus) => {
  if (!isTimeout(error) && httpStatus !== null) return `jenkins ${label} failed (HTTP ${httpStatus})`
  const exit = isTimeout(error) ? 'timeout' : `exit ${error.code ?? '?'}`
  const detail = redactConsoleText(String(error.stderr ?? '').trim().split('\n')[0] ?? '').slice(0, 200)
  return `jenkins ${label} failed (${exit})${detail ? `: ${detail}` : ''}`
}

/** A child failure as an Error naming the verb target, with machine-readable kind and httpStatus. */
const failureError = (verb, label, error) => {
  const httpStatus = httpStatusOf(error.stderr)
  return Object.assign(new Error(failureMessage(label, error, httpStatus)), { kind: kindOf(verb, error, httpStatus), httpStatus })
}

/** @param {{ ci: string, proxy: string, env?: object, run?: Function }} options */
export const createJenkinsIo = ({ ci, proxy, env = process.env, run = defaultRun }) => {
  const childOptions = (verb) => ({ env: childEnv(env, proxy), timeout: TIMEOUTS[verb], maxBuffer: MAX_BUFFER })
  const call = async (verb, args, label) => {
    try {
      const { stdout } = await run(['--ci', ci, verb, ...args], childOptions(verb))
      return JSON.parse(stdout)
    } catch (error) {
      throw failureError(verb, label, error)
    }
  }
  return Object.freeze({
    viewSnapshot: (view) => call('view-snapshot', ['--view', view], `view-snapshot ${view}`),
    console: async (job, n) => capConsole(String((await call('console', ['--job', job, '--build', String(n)], `console ${job}#${n}`)).console ?? '')),
    build: async (job, n) => {
      const b = await call('status', ['--job', job, '--build', String(n)], `status ${job}#${n}`)
      return { number: b.number, url: b.url, result: b.result, timestamp: b.timestamp }
    },
    parentBuild: async (job, n) =>
      toParentBuild(await call('status', ['--job', job, '--build', String(n), '--tree', PARENT_BUILD_TREE], `status ${job}#${n}`)),
    recentBuilds: async (job, limit = 10) =>
      toRecentBuilds(await call('status', ['--job', job, '--tree', recentBuildsTree(limit)], `status ${job} builds`)),
  })
}
