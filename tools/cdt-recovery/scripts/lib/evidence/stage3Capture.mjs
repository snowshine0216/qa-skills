import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { buildAuthoritativeOutputRoot } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { observedStage3Identity, runStage3Playwright, STAGE3_JOURNEYS } from './stage3Journeys.mjs'
import { PILOT_KEYS, orderAssetSet, validatePilotAcquisitionEvidence } from './stage3Evidence.mjs'

export { readStage3CaptureEvidence, STAGE3_JOURNEYS, STAGE3_SPEC } from './stage3Journeys.mjs'

const LIVE_URL = 'http://127.0.0.1:4320/'
const MODES = new Set(['live', 'candidate-isolated'])
const HASH = /^[a-f0-9]{64}$/
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E3.1', expected, actual })
const digestFile = path => { const bytes = readFileSync(path); return { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length } }
const digestBytes = bytes => createHash('sha256').update(bytes).digest('hex')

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

function pinsComplete(pins) {
  return pins != null && typeof pins === 'object' && PILOT_KEYS.every(key =>
    HASH.test(pins[key]?.caseRevision ?? '') && HASH.test(pins[key]?.artifactDigest ?? ''))
}

function identityComplete(value) {
  const context = value?.originContext ?? value?.queueContext
  return value != null && typeof value === 'object' && !Array.isArray(value)
    && typeof value.candidateRevision === 'string' && value.candidateRevision.length > 0
    && typeof value.staticSha === 'string' && typeof value.snapshotId === 'string'
    && typeof value.bundleVersion === 'string' && Number.isInteger(value.reviewRevision)
    && context != null && typeof context === 'object' && pinsComplete(value.casePins)
    && value.assetSet?.index?.path === '/' && HASH.test(value.assetSet.index.sha256 ?? '')
    && value.evidenceIndex?.cases != null && typeof value.evidenceIndex.cases === 'object'
}

function readIdentity(path) {
  if (!path || !isAbsolute(path) || !existsSync(path)) {
    return { issues: [issue('MISSING_CAPTURE_IDENTITY', 'absolute identity JSON', path)] }
  }
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'))
    return identityComplete(value) ? { value: { ...value, assetSet: orderAssetSet(value.assetSet) } }
      : { issues: [issue('INVALID_CAPTURE_IDENTITY', 'candidate/asset/manager/context/casePins/evidenceIndex', value)] }
  } catch { return { issues: [issue('INVALID_CAPTURE_IDENTITY', 'JSON identity object', path)] } }
}

function stage3RequestIssues(request, env) {
  if (!request?.mode || !request.outputRoot || !request.identityPath) {
    return [issue('MISSING_STAGE3_CAPTURE_FLAGS', '--mode live|candidate-isolated --output-root <absolute> --identity <absolute JSON>', {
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
    schema: 'cdt-browser-capture/v1', stageId: '3', evidenceId: 'E3.1', url: request.url,
    mode: 'live', sourceMode: 'live', realInstanceAcceptance: false,
    liveInstance: { status: 'unavailable' }, unresolvedLimits: ['real-instance-acceptance-open'],
    testIds: STAGE3_JOURNEYS, primaryJourneyId: STAGE3_JOURNEYS[0],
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

function acquisitionOrNull(run, identity) {
  if (!run?.journeys) return []
  return validatePilotAcquisitionEvidence({ journeys: run.journeys, expectedIdentity: identity })
}

export async function runStage3Capture(request, runtime = {}) {
  const env = runtime.env ?? process.env
  const flagIssues = stage3RequestIssues(request, env)
  if (flagIssues.length) return { valid: false, issues: flagIssues, receipt: null }
  const identity = runtime.readIdentity ? { value: runtime.readIdentity(request.identityPath) } : readIdentity(request.identityPath)
  if (identity.issues) return { valid: false, issues: identity.issues, receipt: null }
  if (request.mode === 'live') {
    const probe = await (runtime.probeLive ?? (url => defaultProbe(url, runtime.fetchResource ?? defaultFetch)))(request.url)
    if (!probe.listening) return unavailableLive(request, runtime)
  }
  const registry = { 3: { evidenceId: 'E3.1', declaredUrls: declaredUrls(request), journeyIds: STAGE3_JOURNEYS, primaryJourneyId: STAGE3_JOURNEYS[0] } }
  const run = runtime.runJourneys ? null : { journeys: runStage3Playwright({
    outputRoot: request.outputRoot, url: request.url, mode: request.mode,
    identityPath: request.identityPath, candidateRevision: identity.value.candidateRevision,
    execFile: runtime.execFile ?? undefined, env,
  }) }
  const acquisition = acquisitionOrNull(run, identity.value)
  if (acquisition.length) return { valid: false, issues: acquisition, receipt: null }
  const inspect = runtime.inspect ?? (async () => {
    const journeys = run.journeys
    const staticSha = runtime.fetchResource ? digestBytes(await runtime.fetchResource(request.url)) : observedStage3Identity(journeys).staticSha
    return {
      routes: [], projectionSource: 'persisted-reader', actions: [],
      sourceMode: request.mode === 'live' ? 'live' : 'persisted-fixture',
      expectedIdentity: identity.value, observedIdentity: observedStage3Identity(journeys, staticSha),
    }
  })
  return runtime.captureEvidence({
    request: { ...request, evidenceId: 'E3.1', liveStatus: request.mode === 'live' ? 'observed' : 'unavailable', outputRoot: request.outputRoot },
    registry, inspect, runJourneys: runtime.runJourneys ?? (async () => run),
    digestArtifact: runtime.digestArtifact ?? digestFile,
    writeReceipt: receipt => persistReceipt(runtime, request.outputRoot, receipt),
  })
}
