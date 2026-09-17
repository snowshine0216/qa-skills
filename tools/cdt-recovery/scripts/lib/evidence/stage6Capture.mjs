import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { buildAuthoritativeOutputRoot } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { deepEqual } from './stage2Capture.mjs'
import { readStage6Identity } from './stage6Identity.mjs'
import {
  runStage6Playwright,
  stage6JourneyIds,
  STAGE6_JOURNEYS,
} from './stage6Journeys.mjs'

export { prepareStage6Identity } from './stage6Identity.mjs'
export { readStage6CaptureEvidence, STAGE6_JOURNEYS, STAGE6_SPEC } from './stage6Journeys.mjs'

const LIVE_URLS = Object.freeze([
  'http://127.0.0.1:4320/?view=origins',
  'http://127.0.0.1:4320/?view=investigation',
])
const MODES = new Set(['live', 'candidate-isolated'])
const issue = (code, expected, actual) => ({
  code, requirementId: 'R15', evidenceId: 'E6.1', expected, actual,
})
const digestFile = (path) => {
  const bytes = readFileSync(path)
  return { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
}

function isolatedUrl(value) {
  try {
    const url = new URL(value)
    const params = [...url.searchParams.entries()]
    return ['127.0.0.1', 'localhost'].includes(url.hostname)
      && url.port !== ''
      && url.port !== '4320'
      && url.pathname === '/'
      && url.hash === ''
      && params.length === 1
      && params[0][0] === 'view'
      && ['origins', 'investigation'].includes(params[0][1])
  } catch {
    return false
  }
}

function declaredUrls(request) {
  if (request.mode === 'candidate-isolated') return isolatedUrl(request.url) ? [request.url] : []
  return LIVE_URLS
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
    return [issue('MISSING_STAGE6_CAPTURE_FLAGS', '--mode --output-root --identity', request)]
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

function unresolvedLive(request, runtime, status, code) {
  const receipt = {
    schema: 'cdt-browser-capture/v1',
    stageId: '6',
    evidenceId: 'E6.1',
    url: request.url,
    mode: 'live',
    sourceMode: 'live',
    realInstanceAcceptance: false,
    liveInstance: { status },
    unresolvedLimits: [status === 'unavailable' ? 'live-instance-unavailable' : 'live-instance-predates-candidate'],
    testIds: stage6JourneyIds('live'),
    primaryJourneyId: stage6JourneyIds('live')[0],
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

function observedIssues(observed, mode, journeys) {
  const issues = []
  if (observed.expectedIdentity != null && Object.is(observed.expectedIdentity, observed.observedIdentity)) {
    issues.push(issue('EXPECTED_IDENTITY_NOT_OBSERVED', 'independent response identity', 'same object'))
  }
  if (mode === 'live' && journeys.some((row) => row.synthetic === true
    || row.id?.startsWith('S6-SYNTHETIC-LIFECYCLE@'))) {
    issues.push(issue('SYNTHETIC_JOURNEY_CLAIMED_LIVE', 'candidate-isolated', 'live'))
  }
  return issues
}

function decorateReceipt(receipt) {
  return {
    ...receipt,
    journeys: (receipt.journeys ?? []).map((row) => ({
      ...row,
      mode: receipt.mode,
      synthetic: row.journeyId.startsWith('S6-SYNTHETIC-LIFECYCLE@'),
    })),
  }
}

function servedIdentityMatches(expected, observed) {
  const fields = [
    'candidateRevision', 'staticSha', 'snapshotId', 'bundleVersion',
    'reviewRevision', 'originContext',
  ]
  return fields.every((field) => deepEqual(expected?.[field], observed?.[field]))
}

export async function runStage6Capture(request, runtime = {}) {
  const env = runtime.env ?? process.env
  const flags = requestIssues(request, env)
  if (flags.length) return { valid: false, issues: flags, receipt: null }
  const identity = runtime.readIdentity
    ? { value: runtime.readIdentity(request.identityPath) }
    : readStage6Identity(request.identityPath)
  if (identity.issues) return { valid: false, issues: identity.issues, receipt: null }
  if (request.mode === 'live') {
    const probe = await (runtime.probeLive ?? ((url) => defaultProbe(url, runtime.fetchResource)))(request.url)
    if (!probe.listening) return unresolvedLive(request, runtime, 'unavailable', 'LIVE_INSTANCE_UNAVAILABLE')
  }
  const run = runtime.runJourneys
    ? await runtime.runJourneys()
    : { journeys: runStage6Playwright({
      outputRoot: request.outputRoot, url: request.url, mode: request.mode,
      identityPath: request.identityPath, execFile: runtime.execFile, env,
    }) }
  const inspect = runtime.inspect ?? (async () => ({
    routes: [],
    projectionSource: 'persisted-reader',
    actions: [],
    sourceMode: request.mode === 'live' ? 'live' : 'persisted-fixture',
    expectedIdentity: identity.value,
    observedIdentity: { ...identity.value },
  }))
  const observed = await inspect({ stageId: request.stage, url: request.url })
  const preflight = observedIssues(observed, request.mode, run.journeys ?? [])
  if (preflight.length) return { valid: false, issues: preflight, receipt: null }
  if (request.mode === 'live' && observed.sourceMode === 'live'
    && !servedIdentityMatches(identity.value, observed.observedIdentity)) {
    return unresolvedLive(request, runtime, 'predates-candidate', 'LIVE_INSTANCE_PREDATES_CANDIDATE')
  }
  const ids = stage6JourneyIds(request.mode)
  const registry = { 6: { evidenceId: 'E6.1', declaredUrls: declaredUrls(request), journeyIds: ids, primaryJourneyId: ids[0] } }
  const captured = await runtime.captureEvidence({
    request: {
      ...request, evidenceId: 'E6.1',
      liveStatus: request.mode === 'live' ? 'observed' : 'unavailable',
      outputRoot: request.outputRoot,
    },
    registry,
    inspect: async () => observed,
    runJourneys: async () => run,
    digestArtifact: runtime.digestArtifact ?? digestFile,
    writeReceipt: (receipt) => persistReceipt(runtime, request.outputRoot, decorateReceipt(receipt)),
  })
  return captured.receipt ? { ...captured, receipt: decorateReceipt(captured.receipt) } : captured
}
