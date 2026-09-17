const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'browser-capture', expected, actual })
const blockedApi = url => { const path = new URL(url, 'http://local').pathname; return path === '/api/manager' || path.startsWith('/api/origins') || path === '/api/cases' || path.startsWith('/api/cases/') }
const hasManagerInterception = routes => (routes ?? []).some(route => blockedApi(route.url))
const hasProductionMutation = actions => (actions ?? []).some(action =>
  (action.type === 'write' && /(?:^|\/)CURRENT\.json$/.test(action.path ?? ''))
  || (action.type === 'restart' && /(?:^|:)4320(?:\/|$)/.test(action.target ?? '')))
const identityIssues = (expected = {}, observed = {}) => [
  ['staticSha', 'SERVED_STATIC_SHA_MISMATCH'], ['snapshotId', 'API_SNAPSHOT_MISMATCH'],
  ['bundleVersion', 'API_BUNDLE_MISMATCH'], ['reviewRevision', 'API_REVIEW_REVISION_MISMATCH'],
  ['originContext', 'API_ORIGIN_CONTEXT_MISMATCH'], ['casePins', 'CASE_REVISION_MISMATCH'],
  ['candidateRevision', 'CANDIDATE_REVISION_MISMATCH'], ['assetSet', 'SERVED_ASSET_SET_MISMATCH'],
].flatMap(([field, code]) => sameIdentityValue(field, expected[field], observed[field])
    ? [] : [issue(code, expected[field], observed[field])])
export const validateBrowserMode = input => {
  const issues = [
    ...(MODES.has(input.mode) ? [] : [issue('INVALID_BROWSER_MODE', [...MODES], input.mode)]),
    ...(input.declaredUrl === input.requestedUrl
      ? [] : [issue('UNDECLARED_BROWSER_URL', input.declaredUrl, input.requestedUrl)]),
    ...(input.mode === 'live' && hasManagerInterception(input.routes)
      ? [issue('LIVE_MANAGER_INTERCEPTION_FORBIDDEN', 'no /api/manager, /api/origins or /api/cases fulfillment', input.routes)] : []),
    ...(input.mode === 'live' && input.sourceMode === 'persisted-fixture'
      ? [issue('FIXTURE_AS_LIVE', 'observed live instance', input.sourceMode)] : []),
    ...(input.projectionSource === 'persisted-reader'
      ? [] : [issue('PREBUILT_PROJECTION_FORBIDDEN', 'persisted-reader', input.projectionSource)]),
    ...identityIssues(input.expectedIdentity, input.observedIdentity),
    ...(hasProductionMutation(input.actions)
      ? [issue('PRODUCTION_MUTATION_FORBIDDEN', 'read-only live capture', input.actions)] : []),
  ]
  return { valid: issues.length === 0, issues }
}
const validateRequest = (request, registry) => {
  const stage = registry?.[request.stage]
  if (!stage) return { stage: null, issues: [issue('UNDECLARED_BROWSER_STAGE', Object.keys(registry ?? {}), request.stage)] }
  const evidenceIds = Object.values(registry).map(row => row.evidenceId)
  const journeyIds = stage.journeyIds ?? []
  const issues = [
    ...(stage.declaredUrls.includes(request.url) ? [] : [issue('UNDECLARED_BROWSER_URL', stage.declaredUrls, request.url)]),
    ...(request.evidenceId === stage.evidenceId ? [] : [issue('EVIDENCE_ID_MISMATCH', stage.evidenceId, request.evidenceId)]),
    ...(new Set(evidenceIds).size === evidenceIds.length ? [] : [issue('DUPLICATE_EVIDENCE_ID', 'unique IDs', evidenceIds)]),
    ...(new Set(journeyIds).size === journeyIds.length ? [] : [issue('DUPLICATE_JOURNEY_ID', 'unique IDs', journeyIds)]),
  ]
  return { stage, issues }
}
const safePath = (root, path) => {
  if (!root || !isAbsolute(root) || !path || !isAbsolute(path)) return false
  const rel = relative(resolve(root), resolve(path))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}
const logicalPath = (root, artifactPath) => relative(resolve(root), resolve(artifactPath)).split(sep).join('/')
const normalizedUrl = value => new URL(value).href; const sameUrl = (left, right) => { try { return normalizedUrl(left) === normalizedUrl(right) } catch { return false } }
const artifactInputs = journey => [...(journey.artifacts ?? []),
  ...(journey.reportPath ? [{ kind: 'report', path: journey.reportPath }] : []),
  ...(journey.tracePath ? [{ kind: 'trace', path: journey.tracePath }] : [])]
const uniqueArtifacts = journeys => [...new Map(journeys.flatMap(artifactInputs).map(row => [row.path, row])).values()]
const completeJourney = journey => typeof journey.id === 'string' && typeof journey.navigatedUrl === 'string'
  && Number.isInteger(journey.viewport?.width) && Number.isInteger(journey.viewport?.height) && Array.isArray(journey.actions) && journey.actions.length > 0
  && Array.isArray(journey.observations) && journey.observations.length > 0
  && typeof journey.reportPath === 'string' && typeof journey.tracePath === 'string'
const validateRun = (stage, run, outputRoot, requestedUrl) => {
  const journeys = run?.journeys ?? []
  const ids = journeys.map(row => row.id)
  const expected = stage.journeyIds
  const primary = journeys.find(row => row.id === (stage.primaryJourneyId ?? expected[0]))
  const paths = journeys.flatMap(artifactInputs).map(row => row.path)
  const issues = [
    ...(JSON.stringify(ids) === JSON.stringify(expected) ? [] : [issue('JOURNEY_SET_MISMATCH', expected, ids)]),
    ...(new Set(ids).size === ids.length ? [] : [issue('DUPLICATE_JOURNEY_ID', 'unique IDs', ids)]),
    ...(journeys.every(completeJourney)
      ? [] : [issue('INCOMPLETE_JOURNEY_EVIDENCE', 'viewport/actions/observations/report/trace', journeys)]),
    ...(paths.every(path => safePath(outputRoot, path)) ? [] : [issue('UNSAFE_CAPTURE_PATH', outputRoot, paths)]),
    ...(primary && sameUrl(primary.navigatedUrl, requestedUrl)
      ? [] : [issue('PRIMARY_NAVIGATION_URL_MISMATCH', requestedUrl, primary?.navigatedUrl)]),
  ]
  return { journeys, issues }
}
const digestArtifacts = async (journeys, outputRoot, digestArtifact) => Promise.all(
  uniqueArtifacts(journeys).map(async artifact => {
    const digest = await digestArtifact(artifact.path)
    return { ...artifact, kind: PNG_KINDS[artifact.kind] ?? artifact.kind, path: logicalPath(outputRoot, artifact.path), sha256: digest?.sha256, bytes: digest?.bytes }
  }))
const artifactIssues = artifacts => artifacts.flatMap(artifact =>
  typeof artifact.kind === 'string' && artifact.kind.length > 0 && typeof artifact.path === 'string'
    && HASH.test(artifact.sha256 ?? '') && Number.isInteger(artifact.bytes) && artifact.bytes > 0
    ? [] : [issue('INVALID_CAPTURE_ARTIFACT', 'kind/path/bytes/sha256', artifact)])
const journeyReceipts = (journeys, outputRoot) => journeys.map(journey => ({
  journeyId: journey.id, navigatedUrl: normalizedUrl(journey.navigatedUrl), viewport: { ...journey.viewport },
  actions: [...(journey.actions ?? [])], observations: [...(journey.observations ?? [])],
  reportPath: logicalPath(outputRoot, journey.reportPath), tracePath: logicalPath(outputRoot, journey.tracePath),
}))
export const captureEvidence = async ({
  request, registry, inspect, runJourneys,
  digestArtifact = async () => null, writeReceipt = async () => {},
}) => {
  const declaration = validateRequest(request, registry)
  if (declaration.issues.length > 0) return { valid: false, issues: declaration.issues, receipt: null }
  const observed = await inspect({ stageId: request.stage, url: request.url })
  const mode = validateBrowserMode({
    ...observed, stage: request.stage, mode: request.mode,
    declaredUrl: request.url, requestedUrl: request.url,
  })
  if (!mode.valid) return { valid: false, issues: mode.issues, receipt: null }
  const invocation = { stageId: request.stage, url: request.url, journeyIds: [...declaration.stage.journeyIds] }
  const run = await runJourneys(invocation)
  const checkedRun = validateRun(declaration.stage, run, request.outputRoot, request.url)
  if (checkedRun.issues.length > 0) return { valid: false, issues: checkedRun.issues, receipt: null }
  const journeys = checkedRun.journeys.map(row => ({ ...row, observations: [...(row.observations ?? [])] })); const artifacts = await digestArtifacts(journeys, request.outputRoot, digestArtifact)
  const invalidArtifacts = artifactIssues(artifacts)
  if (invalidArtifacts.length > 0) return { valid: false, issues: invalidArtifacts, receipt: null }
  const observations = journeys.flatMap(row => row.observations ?? [])
  const receipt = {
    schema: 'cdt-browser-capture/v1', stageId: request.stage, evidenceId: request.evidenceId,
    url: request.url, mode: request.mode, realInstanceAcceptance: request.mode === 'live' && request.liveStatus !== 'unavailable',
    sourceMode: request.mode === 'live' ? 'live' : 'persisted-fixture',
    liveInstance: { status: request.liveStatus ?? (request.mode === 'live' ? 'observed' : 'not-checked') },
    unresolvedLimits: request.mode === 'live' && request.liveStatus !== 'unavailable' ? [] : ['real-instance-acceptance-open'],
    testIds: [...declaration.stage.journeyIds], primaryJourneyId: declaration.stage.primaryJourneyId ?? declaration.stage.journeyIds[0],
    journeys: journeyReceipts(journeys, request.outputRoot),
    observations,
    servedIdentity: { ...observed.observedIdentity },
    artifacts,
  }
  await writeReceipt(receipt)
  return { valid: true, issues: [], receipt }
}
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveSkillRunDir } from '../../../lib/output.mjs'
import { readPlaywrightEvidence } from './lib/evidence/playwrightCapture.mjs'
import { projectPlaywrightResults } from './lib/evidence/playwrightReport.mjs'
import { parseCaptureArgv, runStage2Capture, sameIdentityValue } from './lib/evidence/stage2Capture.mjs'
import { runStage3Capture } from './lib/evidence/stage3Capture.mjs'
import { runStage4Capture } from './lib/evidence/stage4Capture.mjs'
import { runStage5Capture } from './lib/evidence/stage5Capture.mjs'
import { runStage6Capture } from './lib/evidence/stage6Capture.mjs'
import { runStage7Capture } from './lib/evidence/stage7Capture.mjs'
const MODES = new Set(['live', 'candidate-isolated']); const HASH = /^[a-f0-9]{64}$/
const PNG_KINDS = { 'png-recovery-desktop': 'png-desktop', 'png-recovery-mobile': 'png-mobile' }
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..'); const CONFIG = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs'); const STAGE0_SPEC = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/stage0.spec.mjs')
const BASE_JOURNEYS = ['S0-PERSISTED-SOURCE', 'S0-REFERENCE-PARITY']; const VIEWPORTS = { 'recovery-desktop': { width: 1440, height: 1000 }, 'recovery-mobile': { width: 390, height: 844 } }
const STAGE0_JOURNEYS = Object.keys(VIEWPORTS).flatMap(project => BASE_JOURNEYS.map(id => `${id}@${project}`))
const digestFile = path => { const bytes = readFileSync(path); return { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length } }
const traceRows = trace => execFileSync('unzip', ['-p', trace, '0-trace.network'], { encoding: 'utf8' }).trim().split('\n').map(JSON.parse)
const traceIdentity = trace => {
  const snapshot = traceRows(trace).find(row => row.snapshot?.request?.url?.includes('/api/manager?release='))?.snapshot
  const resource = snapshot?.response?.content?._sha1; if (!resource) throw new Error('Playwright trace lacks the manager API identity')
  return JSON.parse(execFileSync('unzip', ['-p', trace, `resources/${resource}`], { encoding: 'utf8' }))
}
const traceNavigation = trace => traceRows(trace).find(row => row.snapshot?._resourceType === 'document'
  && row.snapshot?.response?.status === 200)?.snapshot?.request?.url
const runPlaywright = (outputRoot, requestedUrl, expectedJourneyIds) => {
  const browserRoot = resolve(outputRoot, 'playwright')
  execFileSync('npx', ['playwright', 'test', STAGE0_SPEC, '--config', CONFIG], {
    cwd: ROOT, env: { ...process.env, CDT_RECOVERY_BROWSER_OUTPUT: browserRoot, CDT_RECOVERY_TARGET_URL: requestedUrl },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const reportPath = resolve(browserRoot, 'report.json')
  const rows = projectPlaywrightResults({ report: JSON.parse(readFileSync(reportPath, 'utf8')), expectedIds: expectedJourneyIds })
  const journeys = rows.map(({ id, title, projectName, result }) => {
    const tracePath = result?.attachments?.find(row => row.name === 'trace')?.path
    const png = tracePath && readdirSync(dirname(tracePath)).find(name => name.endsWith('.png'))
    const evidence = readPlaywrightEvidence({ title, projectName, testResult: result,
      screenshotPath: png && resolve(dirname(tracePath), png), readFile: readFileSync })
    return { id, ...evidence, navigatedUrl: traceNavigation(evidence.tracePath), viewport: VIEWPORTS[projectName],
      actions: [`run:${title}`, `project:${projectName}`], observations: [{ claimId: title, matched: true }, ...evidence.observations], reportPath }
  })
  const manager = traceIdentity(journeys.find(row => row.id.startsWith('S0-PERSISTED-SOURCE'))?.tracePath)
  const staticPath = resolve(ROOT, 'skills/customer-defect-trends/static/index.html')
  return { journeys, identity: { staticSha: digestFile(staticPath).sha256, snapshotId: manager.snapshotId,
    bundleVersion: manager.bundleVersion, reviewRevision: manager.reviewRevision } }
}
export const executeProductionCapture = async (request, runtime = {}) => {
  const runStage = { 2: runStage2Capture, 3: runStage3Capture, 4: runStage4Capture, 5: runStage5Capture, 6: runStage6Capture, 7: runStage7Capture }[String(request.stage)]
  if (runStage) return runStage(request, { ...runtime, captureEvidence })
  const registry = runtime.registry ?? { 0: { evidenceId: 'E0.2', declaredUrls: [request.url], journeyIds: STAGE0_JOURNEYS } }
  if (!registry[request.stage]) return { valid: false, issues: [issue('UNDECLARED_BROWSER_STAGE', Object.keys(registry), request.stage)] }
  const outputRoot = (runtime.resolveOutputRoot ?? resolveSkillRunDir)('customer-defect-trends/recovery', `s${request.stage}`)
  const run = runtime.runJourneys ? null : runPlaywright(outputRoot, request.url, registry[request.stage].journeyIds)
  const inspect = runtime.inspect ?? (async () => ({ routes: [], projectionSource: 'persisted-reader', actions: [], expectedIdentity: run.identity, observedIdentity: run.identity }))
  const write = runtime.writeReceipt ?? ((path, receipt) => writeFileSync(path, `${JSON.stringify(receipt, null, 2)}\n`))
  return captureEvidence({ request: { ...request, evidenceId: registry[request.stage].evidenceId,
    mode: 'candidate-isolated', liveStatus: 'unavailable', outputRoot }, registry, inspect,
    runJourneys: runtime.runJourneys ?? (async () => run), digestArtifact: runtime.digestArtifact ?? digestFile,
    writeReceipt: receipt => write(resolve(outputRoot, 'browser-capture.json'), receipt) })
}
export const runCaptureCli = async ({ argv = process.argv.slice(2), executeCapture = executeProductionCapture, runtime } = {}) => {
  const request = parseCaptureArgv(argv)
  if (!request) return { valid: false, exitCode: 2, issues: [issue('INVALID_CAPTURE_INVOCATION', '--stage N --url URL', argv)] }
  try {
    const result = await executeCapture(request, runtime)
    return result?.valid ? { ...result, exitCode: 0 }
      : { valid: false, exitCode: 3, issues: result?.issues?.length ? result.issues : [issue('CAPTURE_RUNTIME_FAILED', 'nonempty capture result', result)], receipt: result?.receipt ?? null }
  } catch (error) { return { valid: false, exitCode: 3, issues: [issue('CAPTURE_RUNTIME_FAILED', 'successful Playwright capture', error?.message ?? String(error))] } }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = await runCaptureCli()
  process.stdout.write(`${JSON.stringify(result)}\n`); process.exitCode = result.exitCode
}
