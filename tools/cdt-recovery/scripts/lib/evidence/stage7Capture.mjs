import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { buildAuthoritativeOutputRoot } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import {
  observeServedIdentity, observedFromJourneys, readStage7Identity, servedIdentityMatches,
  isolatedExpectedIdentity,
} from './stage7Identity.mjs'
import { declaredUrls, runStage7Playwright, stage7JourneyIds } from './stage7Journeys.mjs'

export { prepareStage7Identity } from './stage7Identity.mjs'
export { readStage7CaptureEvidence, STAGE7_JOURNEYS, STAGE7_SPEC } from './stage7Journeys.mjs'

const MODES = new Set(['live', 'candidate-isolated'])
const RESOLVED_READINESS = new Set(['captured', 'measured'])
const issue = (code, expected, actual) => ({
  code, requirementId: 'R15', evidenceId: 'E7.1', expected, actual,
})
const digestFile = (path) => {
  const bytes = readFileSync(path)
  return { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
}

function beneath(root, candidate) {
  const rel = relative(root, candidate)
  return !rel.startsWith('..') && !isAbsolute(rel)
}

function authoritativeRoot(outputRoot, env) {
  if (!outputRoot || !isAbsolute(outputRoot)) return false
  try {
    const mainRoot = resolveMainRepoRoot({ env })
    if (beneath(buildAuthoritativeOutputRoot(mainRoot), resolve(outputRoot))) return true
    const override = String(env?.QA_SKILLS_MAIN_ROOT ?? '').trim()
    return Boolean(override && isAbsolute(override)
      && beneath(buildAuthoritativeOutputRoot(override), resolve(outputRoot)))
  } catch {
    return false
  }
}

function requestIssues(request, env) {
  if (!request?.mode || !request.outputRoot || !request.identityPath) {
    return [issue('MISSING_STAGE7_CAPTURE_FLAGS', '--mode --output-root --identity', request)]
  }
  if (!MODES.has(request.mode)) return [issue('INVALID_BROWSER_MODE', [...MODES], request.mode)]
  if (!authoritativeRoot(request.outputRoot, env)) {
    return [issue('OUTPUT_ROOT_NOT_AUTHORITATIVE', 'path beneath primary output/', request.outputRoot)]
  }
  const urls = declaredUrls(request)
  return urls.includes(request.url) ? [] : [issue('UNDECLARED_BROWSER_URL', urls, request.url)]
}

function persistReceipt(runtime, outputRoot, receipt) {
  const path = resolve(outputRoot, 'browser-capture.json')
  const write = runtime.writeReceipt
    ?? ((file, body) => writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`))
  write(path, receipt)
}

function notCollected(value) {
  if (value === 'not-collected') return true
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return value.collection === 'not-collected' || value.status === 'not-collected'
    || value.acquisition === 'not-collected' || value.placeholder === 'not-collected'
    || value.code === 'live-snapshot-not-collected'
}

function unresolvedSourceReadiness(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    && typeof value.source === 'string' && !notCollected(value)
    && !RESOLVED_READINESS.has(value.status)
}
const withLimit = (limits, needed, name) => needed && !limits.includes(name) ? [...limits, name] : limits

function decorateReceipt(receipt, mode) {
  const observations = receipt.observations ?? []
  const notCollectedLimits = withLimit([...(receipt.unresolvedLimits ?? [])], mode === 'live' && observations.some(notCollected), 'live-snapshot-not-collected')
  const limits = withLimit(notCollectedLimits, mode === 'live' && observations.some(unresolvedSourceReadiness), 'live-source-readiness-unresolved')
  const accepted = mode === 'live' && receipt.realInstanceAcceptance === true
  return {
    ...receipt,
    sourceMode: mode === 'live' ? 'live' : 'candidate-isolated',
    realInstanceAcceptance: accepted,
    unresolvedLimits: limits,
    e71Accepted: accepted && limits.length === 0,
  }
}

function unresolvedLive(request, runtime, status, code) {
  const ids = stage7JourneyIds('live')
  const receipt = {
    schema: 'cdt-browser-capture/v1',
    stageId: '7',
    evidenceId: 'E7.1',
    url: request.url,
    mode: 'live',
    sourceMode: 'live',
    realInstanceAcceptance: false,
    e71Accepted: false,
    liveInstance: { status },
    unresolvedLimits: [status === 'unavailable' ? 'live-instance-unavailable' : 'live-instance-predates-candidate'],
    testIds: ids,
    primaryJourneyId: ids[0],
    journeys: [],
    observations: [],
    servedIdentity: null,
    artifacts: [],
  }
  mkdirSync(request.outputRoot, { recursive: true })
  persistReceipt(runtime, request.outputRoot, receipt)
  return { valid: false, issues: [issue(code, 'current live candidate', request.url)], receipt }
}

async function defaultProbe(url, fetchResource) {
  try {
    const response = await (fetchResource ? fetchResource(url) : fetch(url))
    return { listening: true, response }
  } catch {
    return { listening: false }
  }
}

function observedIssues(observed, mode) {
  const issues = []
  if (observed.expectedIdentity != null && Object.is(observed.expectedIdentity, observed.observedIdentity)) {
    issues.push(issue('EXPECTED_IDENTITY_NOT_OBSERVED', 'independent response identity', 'same object'))
  }
  if (mode === 'candidate-isolated' && observed.sourceMode === 'live') {
    issues.push(issue('ISOLATED_RELABELLED_LIVE', 'candidate-isolated', 'live'))
  }
  return issues
}

async function defaultObserved(request, identity, journeyIdentity, runtime) {
  const observedIdentity = journeyIdentity
    ?? await observeServedIdentity({ url: request.url, fetchResource: runtime.fetchResource })
  return {
    routes: [],
    projectionSource: 'persisted-reader',
    actions: [],
    sourceMode: request.mode,
    expectedIdentity: identity,
    observedIdentity,
  }
}

export async function runStage7Capture(request, runtime = {}) {
  const env = runtime.env ?? process.env
  const flags = requestIssues(request, env)
  if (flags.length) return { valid: false, issues: flags, receipt: null }
  const identity = runtime.readIdentity
    ? { value: runtime.readIdentity(request.identityPath) }
    : readStage7Identity(request.identityPath)
  if (identity.issues) return { valid: false, issues: identity.issues, receipt: null }
  if (request.mode === 'live') {
    const probe = await (runtime.probeLive ?? ((url) => defaultProbe(url, runtime.fetchResource)))(request.url)
    if (!probe.listening) return unresolvedLive(request, runtime, 'unavailable', 'LIVE_INSTANCE_UNAVAILABLE')
  }
  const run = runtime.runJourneys
    ? await runtime.runJourneys()
    : { journeys: runStage7Playwright({
      outputRoot: request.outputRoot, url: request.url, mode: request.mode,
      identityPath: request.identityPath, execFile: runtime.execFile, env,
    }) }
  const journeyIdentity = observedFromJourneys(run.journeys)
  if (journeyIdentity.issues.length) return { valid: false, issues: journeyIdentity.issues, receipt: null }
  const inspect = runtime.inspect
    ?? (() => defaultObserved(request, identity.value, journeyIdentity.value, runtime))
  const observed = await inspect({ stageId: request.stage, url: request.url })
  const preflight = observedIssues(observed, request.mode)
  if (preflight.length) return { valid: false, issues: preflight, receipt: null }
  if (request.mode === 'live' && observed.sourceMode === 'live'
    && !servedIdentityMatches(identity.value, observed.observedIdentity)) {
    return unresolvedLive(request, runtime, 'predates-candidate', 'LIVE_INSTANCE_PREDATES_CANDIDATE')
  }
  const inspected = request.mode === 'candidate-isolated'
    ? { ...observed, expectedIdentity: isolatedExpectedIdentity(identity.value) }
    : observed
  const ids = stage7JourneyIds(request.mode)
  const registry = { 7: { evidenceId: 'E7.1', declaredUrls: declaredUrls(request), journeyIds: ids, primaryJourneyId: ids[0] } }
  const captured = await runtime.captureEvidence({
    request: {
      ...request, evidenceId: 'E7.1',
      liveStatus: request.mode === 'live' ? 'observed' : 'unavailable',
      outputRoot: request.outputRoot,
    },
    registry,
    inspect: async () => inspected,
    runJourneys: async () => run,
    digestArtifact: runtime.digestArtifact ?? digestFile,
    writeReceipt: (receipt) => persistReceipt(runtime, request.outputRoot, decorateReceipt(receipt, request.mode)),
  })
  return captured.receipt
    ? { ...captured, receipt: decorateReceipt(captured.receipt, request.mode) }
    : captured
}
