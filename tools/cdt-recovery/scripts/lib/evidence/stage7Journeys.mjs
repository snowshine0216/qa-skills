import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectPlaywrightResults } from './playwrightReport.mjs'

export const VIEWPORTS = Object.freeze({
  'recovery-desktop': { width: 1440, height: 1000 },
  'recovery-mobile': { width: 390, height: 844 },
})
export const LIVE_URLS = Object.freeze([
  'http://127.0.0.1:4320/?view=statistics',
  'http://127.0.0.1:4320/?view=origins',
  'http://127.0.0.1:4320/?view=investigation',
])
const VIEWS = new Set(['statistics', 'origins', 'investigation'])

export function isolatedUrl(value) {
  try {
    const url = new URL(value)
    const params = [...url.searchParams.entries()]
    return ['127.0.0.1', 'localhost'].includes(url.hostname)
      && url.port !== '' && url.port !== '4320'
      && url.pathname === '/' && url.hash === ''
      && params.length === 1 && params[0][0] === 'view' && VIEWS.has(params[0][1])
  } catch {
    return false
  }
}

export function declaredUrls(request) {
  if (request.mode === 'candidate-isolated') return isolatedUrl(request.url) ? [request.url] : []
  return LIVE_URLS
}
const TITLES = Object.freeze({
  'J-END-01': { requiredMode: ['live', 'candidate-isolated'] },
  'J-END-02': { requiredMode: ['live', 'candidate-isolated'] },
  'J-END-03': { requiredMode: ['live', 'candidate-isolated'] },
  'J-END-04': { requiredMode: ['live', 'candidate-isolated'] },
  'J-END-05': { requiredMode: ['live', 'candidate-isolated'] },
  'J-END-06': { requiredMode: ['live', 'candidate-isolated'] },
  'J-END-07': { requiredMode: ['candidate-isolated'] },
  'J-END-08': { requiredMode: ['live', 'candidate-isolated'] },
})
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const CONFIG = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs')
export const STAGE7_SPEC = resolve(ROOT, 'skills/customer-defect-trends/scripts/test/browser/recovery/end-to-end.spec.mjs')
const PNG_KINDS = Object.freeze({
  'recovery-desktop': 'png-desktop',
  'recovery-mobile': 'png-mobile',
})
const attachment = (result, name) => result?.attachments?.find((row) => row.name === name)
const attach = (result, name) => attachment(result, name)?.path
const attachmentBytes = (row, readFile) => {
  if (!row) return null
  return row.path
    ? readFile(row.path)
    : row.body == null ? null : (Buffer.isBuffer(row.body) ? row.body : Buffer.from(row.body, 'base64'))
}
const jsonEvidence = (result, name, tracePath, readFile) => {
  const row = attachment(result, name)
  const bytes = attachmentBytes(row, readFile)
  if (bytes == null) return null
  const value = JSON.parse(bytes.toString('utf8'))
  const path = row.path ?? resolve(dirname(tracePath), `${name}.json`)
  return { path, value, inlineBytes: row.path ? null : bytes }
}
const retainEvidence = evidence => {
  if (evidence?.inlineBytes) writeFileSync(evidence.path, evidence.inlineBytes)
  return evidence
}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const declaredObservations = value => Array.isArray(value?.observations) ? value.observations : []
const validObservation = row => object(row) && typeof row.source === 'string'
  && row.source.length > 0 && typeof row.status === 'string' && row.status.length > 0
const IDENTITY_FIELDS = Object.freeze([
  'staticSha', 'snapshotId', 'bundleVersion', 'reviewRevision', 'candidateRevision',
])

function validIdentityObservation(value) {
  if (!object(value) || !IDENTITY_FIELDS.every(field => Object.hasOwn(value, field))) return false
  if (!/^[a-f0-9]{64}$/.test(value.staticSha) || typeof value.snapshotId !== 'string'
    || value.snapshotId.length === 0 || typeof value.bundleVersion !== 'string'
    || value.bundleVersion.length === 0 || !Number.isInteger(value.reviewRevision)) return false
  if (value.status === 'captured') {
    return typeof value.candidateRevision === 'string' && value.candidateRevision.length > 0
  }
  return value.status === 'not-collected' && value.candidateRevision === null
}

const managerMatchesIdentity = (manager, identity) => IDENTITY_FIELDS.every(field =>
  !Object.hasOwn(manager, field) || Object.is(manager[field], identity[field]))

function requireStage7Evidence(result, title, tracePath, readFile) {
  const evidence = jsonEvidence(result, 'stage7-journey-evidence', tracePath, readFile)
  if (!evidence) throw new Error(`Missing Stage7 capture evidence: ${title}`)
  const value = evidence.value
  const valid = object(value) && value.schema === 'cdt-stage7-journey-evidence/v1'
    && value.journeyId === title && ['live', 'candidate-isolated'].includes(value.captureMode)
    && typeof value.targetUrl === 'string' && value.targetUrl.length > 0
    && object(value.api) && object(value.api.manager) && Array.isArray(value.observations)
    && value.observations.every(validObservation) && validIdentityObservation(value.identityObservation)
    && managerMatchesIdentity(value.api.manager, value.identityObservation)
  if (!valid) throw new Error(`Invalid Stage7 capture evidence: ${title}`)
  return retainEvidence(evidence)
}

function readinessObservations(findings, declared) {
  const readiness = object(findings?.readiness) ? findings.readiness : {}
  const sources = new Set(declared.map(row => row?.source).filter(Boolean))
  return Object.entries(readiness).flatMap(([name, state]) => {
    const source = `findings.${name}`
    return object(state) && !sources.has(source) ? [{ ...state, source }] : []
  })
}

function captureObservations(journeyId, stage7, journey, findings) {
  const identity = object(stage7?.identityObservation) ? [stage7.identityObservation] : []
  const declared = [...declaredObservations(stage7), ...identity, ...declaredObservations(journey)]
  return [{ journeyId }, ...declared, ...readinessObservations(findings, declared)]
}

const captureIdentity = stage7 => Object.fromEntries(
  IDENTITY_FIELDS.map(field => [field, stage7.identityObservation[field]]),
)

export function stage7JourneyIds(mode) {
  const titles = Object.entries(TITLES)
    .filter(([, value]) => value.requiredMode.includes(mode))
    .map(([id]) => id)
  return Object.keys(VIEWPORTS).flatMap((project) => titles.map((id) => `${id}@${project}`))
}

export function readStage7CaptureEvidence({ title, projectName, testResult, readFile }) {
  const tracePath = attach(testResult, 'trace')
  const screenshots = tracePath && readdirSync(dirname(tracePath)).filter((name) => name.endsWith('.png'))
  if (testResult?.status !== 'passed' || !tracePath || !screenshots?.length) {
    throw new Error(`Incomplete Playwright result: ${title}@${projectName}`)
  }
  const htmlPath = attach(testResult, 'reviewed-html')
  const stage7 = requireStage7Evidence(testResult, title, tracePath, readFile)
  const journey = retainEvidence(jsonEvidence(testResult, 'journey-evidence', tracePath, readFile))
  const findings = retainEvidence(jsonEvidence(testResult, 'findings-api', tracePath, readFile))
  const journeyId = `${title}@${projectName}`
  return {
    status: 'passed',
    tracePath,
    observations: captureObservations(journeyId, stage7?.value, journey?.value, findings?.value),
    artifacts: [
      ...screenshots.map((name) => ({ kind: PNG_KINDS[projectName], path: resolve(dirname(tracePath), name) })),
      ...(htmlPath ? [{ kind: 'html', path: htmlPath }] : []),
      ...[journey?.path, findings?.path, stage7?.path, attach(testResult, 'served-identity')]
        .filter(Boolean).map((path) => ({ kind: 'api-json', path })),
    ],
    identity: captureIdentity(stage7.value),
  }
}

export function runStage7Playwright({
  outputRoot, url, mode, identityPath, execFile = execFileSync, env,
}) {
  const browserRoot = resolve(outputRoot, 'playwright')
  const expectedIds = stage7JourneyIds(mode)
  const args = ['playwright', 'test', STAGE7_SPEC, '--config', CONFIG]
  if (mode === 'live') args.push('--grep-invert', '^J-END-07$')
  mkdirSync(browserRoot, { recursive: true })
  execFile('npx', args, {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...env,
      CDT_RECOVERY_BROWSER_OUTPUT: browserRoot,
      CDT_RECOVERY_TARGET_URL: url,
      CDT_RECOVERY_CAPTURE_MODE: mode,
      ...(identityPath ? { CDT_RECOVERY_IDENTITY: identityPath } : {}),
    },
  })
  const reportPath = resolve(browserRoot, 'report.json')
  return projectPlaywrightResults({
    report: JSON.parse(readFileSync(reportPath, 'utf8')), expectedIds,
  }).map(({ id, title, projectName, result }) => {
    const evidence = readStage7CaptureEvidence({
      title, projectName, testResult: result, readFile: readFileSync,
    })
    return {
      id, ...evidence, mode, navigatedUrl: url, viewport: VIEWPORTS[projectName],
      actions: [`run:${title}`, `project:${projectName}`],
      observations: evidence.observations, reportPath,
    }
  })
}

export const STAGE7_JOURNEYS = Object.freeze(stage7JourneyIds('candidate-isolated'))
