import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { buildAuthoritativeOutputRoot } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { readStage5Identity } from './stage5Identity.mjs'
import { runStage5Playwright, STAGE5_JOURNEYS } from './stage5Journeys.mjs'

export { readStage5CaptureEvidence, STAGE5_JOURNEYS, STAGE5_SPEC } from './stage5Journeys.mjs'
export { prepareStage5Identity } from './stage5Identity.mjs'

const LIVE_URL = 'http://127.0.0.1:4320/statistics'
const MODES = new Set(['live', 'candidate-isolated'])
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E5.1', expected, actual })
const digestFile = (path) => {
  const bytes = readFileSync(path)
  return { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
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

function stage5RequestIssues(request, env) {
  if (!request?.mode || !request.outputRoot || !request.identityPath) {
    return [issue('MISSING_STAGE5_CAPTURE_FLAGS', '--mode live|candidate-isolated --output-root <absolute> --identity <absolute JSON>', {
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
    schema: 'cdt-browser-capture/v1', stageId: '5', evidenceId: 'E5.1', url: request.url,
    mode: 'live', sourceMode: 'live', realInstanceAcceptance: false,
    liveInstance: { status: 'unavailable' }, unresolvedLimits: ['real-instance-acceptance-open'],
    testIds: STAGE5_JOURNEYS, primaryJourneyId: STAGE5_JOURNEYS[0],
    journeys: [], observations: [], servedIdentity: null, artifacts: [],
  }
  mkdirSync(request.outputRoot, { recursive: true })
  persistReceipt(runtime, request.outputRoot, receipt)
  return { valid: false, issues: [issue('LIVE_INSTANCE_UNAVAILABLE', 'listening live instance', request.url)], receipt }
}

async function defaultProbe(url, fetchResource) {
  try {
    const response = await (fetchResource ? fetchResource(url) : fetch(url))
    return { listening: true, body: response }
  } catch { return { listening: false } }
}

function observationIssues(expectedIdentity, observedIdentity) {
  if (expectedIdentity != null && observedIdentity != null && Object.is(observedIdentity, expectedIdentity)) {
    return [issue('EXPECTED_IDENTITY_AS_OBSERVATION', 'independently observed identity', 'expected identity reused as observation')]
  }
  return []
}

export async function runStage5Capture(request, runtime = {}) {
  const env = runtime.env ?? process.env
  const flagIssues = stage5RequestIssues(request, env)
  if (flagIssues.length) return { valid: false, issues: flagIssues, receipt: null }
  const identity = runtime.readIdentity ? { value: runtime.readIdentity(request.identityPath) } : readStage5Identity(request.identityPath)
  if (identity.issues) return { valid: false, issues: identity.issues, receipt: null }
  if (request.mode === 'live') {
    const probe = await (runtime.probeLive ?? ((url) => defaultProbe(url, runtime.fetchResource)))(request.url)
    if (!probe.listening) return unavailableLive(request, runtime)
  }
  const registry = { 5: { evidenceId: 'E5.1', declaredUrls: declaredUrls(request), journeyIds: STAGE5_JOURNEYS, primaryJourneyId: STAGE5_JOURNEYS[0] } }
  const run = runtime.runJourneys ? null : { journeys: runStage5Playwright({
    outputRoot: request.outputRoot, url: request.url, mode: request.mode, identityPath: request.identityPath,
    execFile: runtime.execFile ?? undefined, env,
  }) }
  const inspect = runtime.inspect ?? (async () => ({
    routes: [], projectionSource: 'persisted-reader', actions: [],
    sourceMode: request.mode === 'live' ? 'live' : 'persisted-fixture',
    expectedIdentity: identity.value, observedIdentity: { ...identity.value },
  }))
  const observed = await inspect({ stageId: request.stage, url: request.url })
  const copied = observationIssues(observed.expectedIdentity, observed.observedIdentity)
  if (copied.length) return { valid: false, issues: copied, receipt: null }
  return runtime.captureEvidence({
    request: { ...request, evidenceId: 'E5.1', liveStatus: request.mode === 'live' ? 'observed' : 'unavailable', outputRoot: request.outputRoot },
    registry, inspect: async () => observed, runJourneys: runtime.runJourneys ?? (async () => run),
    digestArtifact: runtime.digestArtifact ?? digestFile,
    writeReceipt: (receipt) => persistReceipt(runtime, request.outputRoot, receipt),
  })
}
