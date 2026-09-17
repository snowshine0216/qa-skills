import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { buildAuthoritativeOutputRoot } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { observedFromJourneys, runStage2Playwright, STAGE2_JOURNEYS } from './stage2Journeys.mjs'

export { readStage2CaptureEvidence, STAGE2_JOURNEYS, STAGE2_SPEC } from './stage2Journeys.mjs'

const LIVE_URL = 'http://127.0.0.1:4320/'
const MODES = new Set(['live', 'candidate-isolated'])
const IDENTITY_FIELDS = ['staticSha', 'snapshotId', 'bundleVersion', 'reviewRevision', 'originContext']
const STAGE0_FLAGS = new Set(['--stage', '--url'])
const STAGE2_FLAGS = new Set(['--stage', '--url', '--mode', '--output-root', '--identity'])
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E2.1', expected, actual })
const digestFile = path => { const bytes = readFileSync(path); return { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length } }
const digestBytes = bytes => createHash('sha256').update(bytes).digest('hex')

export function deepEqual(left, right) {
  if (Object.is(left, right)) return true
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length
    && keys.every(key => Object.hasOwn(right, key) && deepEqual(left[key], right[key]))
}

const DEEP_IDENTITY = new Set(['originContext', 'queueContext', 'casePins', 'assetSet'])
export function sameIdentityValue(field, expected, observed) {
  return DEEP_IDENTITY.has(field) ? deepEqual(expected, observed) : expected === observed
}

export function parseCaptureArgv(argv) {
  const values = {}
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index]
    if (!flag?.startsWith?.('--') || values[flag] || !argv[index + 1]) return null
    values[flag] = argv[index + 1]
  }
  try {
    const url = new URL(values['--url'])
    if (!/^\d+$/.test(values['--stage'] ?? '') || !['http:', 'https:'].includes(url.protocol)) return null
    const stage = values['--stage']; const flags = Object.keys(values)
    if (stage === '2' || stage === '3' || stage === '4' || stage === '5' || stage === '6' || stage === '7') {
      if (flags.some(flag => !STAGE2_FLAGS.has(flag))) return null
      return { stage, url: url.href, mode: values['--mode'], outputRoot: values['--output-root'], identityPath: values['--identity'] }
    }
    if (flags.some(flag => !STAGE0_FLAGS.has(flag))) return null
    return { stage, url: url.href }
  } catch { return null }
}

function isolatedLocalhost(url) {
  try {
    const parsed = new URL(url)
    return ['127.0.0.1', 'localhost'].includes(parsed.hostname) && parsed.port !== '' && parsed.port !== '4320'
      && parsed.pathname === '/' && !parsed.search && !parsed.hash
  } catch { return false }
}

function declaredUrls(request) {
  if (request.mode === 'candidate-isolated') return isolatedLocalhost(request.url) ? [request.url] : []
  return [LIVE_URL]
}

function beneath(root, candidate) {
  const rel = relative(root, candidate)
  return !rel.startsWith('..') && !isAbsolute(rel)
}

function authoritativeOutputRoot(outputRoot, env) {
  if (!outputRoot || !isAbsolute(outputRoot)) return false
  try {
    const resolved = resolve(outputRoot)
    const mainRoot = resolveMainRepoRoot({ env })
    if (beneath(buildAuthoritativeOutputRoot(mainRoot), resolved)) return true
    const override = String(env?.QA_SKILLS_MAIN_ROOT || '').trim()
    return Boolean(override && isAbsolute(override) && beneath(buildAuthoritativeOutputRoot(override), resolved))
  } catch { return false }
}

function identityComplete(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    && IDENTITY_FIELDS.every(key => Object.hasOwn(value, key))
    && value.originContext != null && typeof value.originContext === 'object'
}

function readIdentity(path) {
  if (!path || !isAbsolute(path) || !existsSync(path)) {
    return { issues: [issue('MISSING_CAPTURE_IDENTITY', 'absolute identity JSON', path)] }
  }
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'))
    return identityComplete(value) ? { value }
      : { issues: [issue('INVALID_CAPTURE_IDENTITY', 'staticSha/snapshotId/bundleVersion/reviewRevision/originContext', value)] }
  } catch { return { issues: [issue('INVALID_CAPTURE_IDENTITY', 'JSON identity object', path)] } }
}

function stage2RequestIssues(request, env) {
  if (!request?.mode || !request.outputRoot || !request.identityPath) {
    return [issue('MISSING_STAGE2_CAPTURE_FLAGS', '--mode live|candidate-isolated --output-root <absolute> --identity <absolute JSON>', {
      mode: request?.mode, outputRoot: request?.outputRoot, identityPath: request?.identityPath,
    })]
  }
  if (!MODES.has(request.mode)) return [issue('INVALID_BROWSER_MODE', [...MODES], request.mode)]
  if (!authoritativeOutputRoot(request.outputRoot, env)) {
    return [issue('OUTPUT_ROOT_NOT_AUTHORITATIVE', 'absolute path beneath primary checkout output/', request.outputRoot)]
  }
  const urls = declaredUrls(request)
  return urls.includes(request.url) ? [] : [issue('UNDECLARED_BROWSER_URL', urls, request.url)]
}

function persistReceipt(runtime, outputRoot, receipt) {
  const path = resolve(outputRoot, 'browser-capture.json')
  const write = runtime.writeReceipt ?? ((file, body) => writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`))
  write(path, receipt)
}

function unavailableLive(request, runtime) {
  const receipt = {
    schema: 'cdt-browser-capture/v1', stageId: '2', evidenceId: 'E2.1', url: request.url,
    mode: 'live', sourceMode: 'live', realInstanceAcceptance: false,
    liveInstance: { status: 'unavailable' }, unresolvedLimits: ['real-instance-acceptance-open'],
    testIds: STAGE2_JOURNEYS, primaryJourneyId: STAGE2_JOURNEYS[0],
    journeys: [], observations: [], servedIdentity: null, artifacts: [],
  }
  mkdirSync(request.outputRoot, { recursive: true })
  persistReceipt(runtime, request.outputRoot, receipt)
  return { valid: false, issues: [issue('LIVE_INSTANCE_UNAVAILABLE', 'listening live instance', request.url)], receipt }
}

async function defaultFetch(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

async function defaultProbe(url, fetchResource) {
  try { return { listening: true, body: await fetchResource(url) } } catch { return { listening: false } }
}

export async function runStage2Capture(request, runtime = {}) {
  const env = runtime.env ?? process.env
  const flagIssues = stage2RequestIssues(request, env)
  if (flagIssues.length) return { valid: false, issues: flagIssues, receipt: null }
  const identity = runtime.readIdentity ? { value: runtime.readIdentity(request.identityPath) } : readIdentity(request.identityPath)
  if (identity.issues) return { valid: false, issues: identity.issues, receipt: null }
  if (request.mode === 'live') {
    const probe = await (runtime.probeLive ?? (url => defaultProbe(url, runtime.fetchResource ?? defaultFetch)))(request.url)
    if (!probe.listening) return unavailableLive(request, runtime)
  }
  const registry = { 2: { evidenceId: 'E2.1', declaredUrls: declaredUrls(request), journeyIds: STAGE2_JOURNEYS, primaryJourneyId: STAGE2_JOURNEYS[0] } }
  const run = runtime.runJourneys ? null : { journeys: runStage2Playwright({ outputRoot: request.outputRoot, url: request.url, mode: request.mode, execFile: runtime.execFile ?? undefined, env }) }
  const inspect = runtime.inspect ?? (async () => {
    const journeys = run.journeys
    const staticSha = runtime.fetchResource ? digestBytes(await runtime.fetchResource(request.url)) : observedFromJourneys(journeys).staticSha
    return {
      routes: [], projectionSource: 'persisted-reader', actions: [],
      sourceMode: request.mode === 'live' ? 'live' : 'persisted-fixture',
      expectedIdentity: identity.value, observedIdentity: observedFromJourneys(journeys, staticSha),
    }
  })
  return runtime.captureEvidence({
    request: { ...request, evidenceId: 'E2.1', liveStatus: request.mode === 'live' ? 'observed' : 'unavailable', outputRoot: request.outputRoot },
    registry, inspect, runJourneys: runtime.runJourneys ?? (async () => run),
    digestArtifact: runtime.digestArtifact ?? digestFile,
    writeReceipt: receipt => persistReceipt(runtime, request.outputRoot, receipt),
  })
}
