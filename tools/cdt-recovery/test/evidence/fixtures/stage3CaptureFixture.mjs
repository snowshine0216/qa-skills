import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const LIVE_URL = 'http://127.0.0.1:4320/'
export const ISOLATED_URL = 'http://127.0.0.1:59992/'
export const SERVED_HTML = '<!doctype html><title>served-from-http-s3</title>'
export const SERVED_SHA = createHash('sha256').update(SERVED_HTML).digest('hex')
export const CANDIDATE_REVISION = 'candidate-rev-stage3'
export const PR_9507 = 'https://github.com/mstr-kiai/web-dossier/pull/20507'
export const PILOT_KEYS = Object.freeze([
  'BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942',
])
export const STAGE3_JOURNEYS = Object.freeze([
  'S3-INVESTIGATION-PARITY@recovery-desktop', 'S3-PILOT-LINKS@recovery-desktop',
  'S3-INVESTIGATION-PARITY@recovery-mobile', 'S3-PILOT-LINKS@recovery-mobile',
])
export const QUEUE_CONTEXT = Object.freeze({
  snapshotId: 'snap-1', reviewRevision: 3, lineageRevision: 'lin-1',
  featureRelease: null, bundleVersion: null, caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})
const sha = value => createHash('sha256').update(value).digest('hex')
export const SHARED_SOURCE = sha('BCIN-9122')
const pin = key => ({ caseRevision: sha(`rev:${key}`), artifactDigest: sha(`art:${key}`) })
export const CASE_PINS = Object.freeze(Object.fromEntries(PILOT_KEYS.map(key => [key, pin(key)])))
export const ASSET_SET = Object.freeze({
  index: { path: '/', sha256: SERVED_SHA },
  scripts: [
    { path: '/investigation/events.mjs', sha256: sha('investigation-events') },
    { path: '/investigation/render.mjs', sha256: sha('investigation-render') },
  ],
  styles: [{ path: '/investigation/investigation.css', sha256: sha('investigation-css') }],
})
const SUMMARIES = Object.freeze({
  'BCIN-6936': 'Library filter X drops rows', 'BCIN-6968': 'Web filter Y drops rows',
  'BCDA-9507': 'iframe never paints the selected dossier',
  'BCDA-8065': 'same-release dossier export truncates',
  'BCFR-4871': 'reviewed unknown origin remains null',
  'BCED-4942': 'later-label iframe never paints',
})
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value)}\n`)

export function ledgerFor(key) {
  const shared = key === 'BCIN-6936' || key === 'BCIN-6968'
  return {
    caseKey: key, runId: 'run-fixture', ledgerId: `ledger-${key}`,
    receiptIds: [sha(`receipt:${key}`)],
    sourceHashes: [shared ? SHARED_SOURCE : sha(`src:${key}`)],
    attemptedScopes: ['jira-issue', 'github-search'],
    budget: { requestCeiling: 90, elapsedMs: 900000 },
    cost: { requestCount: key === 'BCFR-4871' ? 2 : 1, elapsedMs: 12 },
    outcome: key === 'BCFR-4871' ? 'bounded-search-incomplete' : 'captured',
    status: key === 'BCFR-4871' ? 'identity-unresolved' : 'captured',
    limitations: key === 'BCFR-4871' ? ['origin-unresolved'] : [],
    nextAction: key === 'BCFR-4871' ? 'continue-bounded-source-search' : null,
    dependentCaseKeys: shared ? ['BCIN-6936', 'BCIN-6968'] : [key],
  }
}

export function evidenceIndex(outputRoot) {
  return {
    schema: 'cdt-s3-evidence-index/v1',
    cases: Object.fromEntries(PILOT_KEYS.map(key => [key, {
      runId: 'run-fixture', ledgerId: `ledger-${key}`, receiptIds: [sha(`receipt:${key}`)],
      locators: [{ kind: 'acquisition-ledger', path: resolve(outputRoot, 'ledgers', `${key}.json`) }],
      sourceHashes: ledgerFor(key).sourceHashes, dependentCaseKeys: ledgerFor(key).dependentCaseKeys,
    }])),
  }
}

export const expectedIdentity = (outputRoot) => ({
  candidateRevision: CANDIDATE_REVISION, staticSha: SERVED_SHA, assetSet: { ...ASSET_SET,
    scripts: ASSET_SET.scripts.map(row => ({ ...row })), styles: ASSET_SET.styles.map(row => ({ ...row })) },
  snapshotId: 'snap-1', bundleVersion: 'bundle-1', reviewRevision: 3,
  originContext: { ...QUEUE_CONTEXT }, queueContext: { ...QUEUE_CONTEXT },
  casePins: Object.fromEntries(PILOT_KEYS.map(key => [key, { ...CASE_PINS[key] }])),
  evidenceIndex: evidenceIndex(outputRoot),
})

export function writeLedgers(outputRoot) {
  const dir = resolve(outputRoot, 'ledgers')
  mkdirSync(dir, { recursive: true })
  for (const key of PILOT_KEYS) writeJson(resolve(dir, `${key}.json`), ledgerFor(key))
}

export async function tempPrimary() {
  const mainRoot = await mkdtemp(join(tmpdir(), 'cdt-s3-capture-'))
  const outputRoot = resolve(mainRoot, 'output/customer-defect-trends/recovery/s3')
  mkdirSync(outputRoot, { recursive: true })
  writeLedgers(outputRoot)
  const identity = expectedIdentity(outputRoot)
  const identityPath = resolve(outputRoot, 'capture-identity.json')
  await writeFile(identityPath, `${JSON.stringify(identity, null, 2)}\n`)
  return { mainRoot, outputRoot, identityPath, identity }
}

const viewport = project => project === 'recovery-desktop'
  ? { width: 1440, height: 1000 } : { width: 390, height: 844 }

function hierarchy() {
  return {
    queue: true, nodeIds: [...PILOT_KEYS.slice(0, 0), 'customer', 'change', 'artifact', 'tests', 'investigation', 'action'],
    supportingEvidence: true, proposedAction: true, topSummary: false, healthStrip: false, populationStat: false,
  }
}

function pilotLink(key) {
  return {
    caseKey: key, complaintSummary: SUMMARIES[key],
    sourceRelease: key === 'BCED-4942' ? '26.02' : key === 'BCFR-4871' ? null : 'recorded',
    reviewedUnknown: key === 'BCFR-4871',
    evidenceUrls: key === 'BCDA-9507' ? [PR_9507] : [],
    artifactReason: key === 'BCDA-9507' ? 'pr-link-is-not-affected-artifact'
      : key === 'BCFR-4871' ? 'bounded-search-incomplete' : 'artifact-inclusion-unresolved',
    testsReason: key === 'BCDA-9507' ? 'artifact-applicability-unresolved' : 'not-attempted',
  }
}

export function journeyEvidence(id, project) {
  const actions = ['open-declared-url', 'open-origins', 'select-report-build-25.12', 'open-investigation',
    'inspect-hierarchy', 'open-six-pilots'].map(action => ({ action, result: 'observed' }))
  return {
    schema: 'cdt-stage3-journey/v1', journeyId: id, actions, primaryDeepLinked: false,
    layout: { viewport: viewport(project), documentOverflow: false, bodyOverflow: false },
    servedAssets: { ...ASSET_SET, scripts: ASSET_SET.scripts.map(row => ({ ...row })),
      styles: ASSET_SET.styles.map(row => ({ ...row })) },
    hierarchy: hierarchy(),
    referenceComparison: { source: 'frozen-reference', sha256: sha('reference'), currentProductionC: true,
      hierarchy: hierarchy() },
    casePins: Object.fromEntries(PILOT_KEYS.map(key => [key, { ...CASE_PINS[key] }])),
    packetBodyDigests: Object.fromEntries(PILOT_KEYS.map(key => [key, sha(`body:${key}`)])),
    pilotAcquisition: Object.fromEntries(PILOT_KEYS.map(key => [key, ledgerFor(key)])),
    pilotLinks: PILOT_KEYS.map(pilotLink),
    queue: { context: { ...QUEUE_CONTEXT }, keys: [...PILOT_KEYS] },
  }
}

export function writeJourneyFiles(dir, id, url, mutate = value => value) {
  mkdirSync(dir, { recursive: true })
  const title = id.split('@')[0]
  const projectName = id.endsWith('desktop') ? 'recovery-desktop' : 'recovery-mobile'
  const paths = Object.fromEntries(['trace', 'png', 'html', 'manager', 'queue', 'case', 'served', 'journey']
    .map(name => [name, join(dir, `${name}.${name === 'png' ? 'png' : name === 'html' ? 'html' : name === 'trace' ? 'zip' : 'json'}`)]))
  writeFileSync(paths.trace, `trace:${id}`); writeFileSync(paths.png, `png:${id}`)
  writeFileSync(paths.html, `<html>${id}</html>`)
  writeJson(paths.manager, { snapshotId: 'snap-1', bundleVersion: 'bundle-1', reviewRevision: 3 })
  writeJson(paths.queue, { context: { ...QUEUE_CONTEXT }, rows: PILOT_KEYS.map(caseKey => ({ caseKey, ...CASE_PINS[caseKey] })) })
  writeJson(paths.case, { caseKey: 'BCDA-9507', context: { ...QUEUE_CONTEXT, caseRevision: CASE_PINS['BCDA-9507'].caseRevision } })
  writeJson(paths.served, { staticSha: SERVED_SHA, candidateRevision: CANDIDATE_REVISION, source: 'http-get', url })
  writeJson(paths.journey, mutate(journeyEvidence(id, projectName)))
  const attachments = [
    ['trace', paths.trace], ['reviewed-html', paths.html], ['manager-api', paths.manager],
    ['queue-api', paths.queue], ['case-api', paths.case], ['served-identity', paths.served],
    ['journey-evidence', paths.journey],
  ].map(([name, path]) => ({ name, path }))
  return { title, projectName, files: paths, attachments }
}

export function writeStage3Report({ outputRoot, url, mutate }) {
  const browserRoot = resolve(outputRoot, 'playwright'); const artifacts = resolve(browserRoot, 'artifacts')
  mkdirSync(artifacts, { recursive: true })
  const rows = STAGE3_JOURNEYS.map((id, index) => writeJourneyFiles(
    join(artifacts, `j${index}`), id, url, value => mutate?.(value, id) ?? value,
  ))
  const specs = ['S3-INVESTIGATION-PARITY', 'S3-PILOT-LINKS'].map(title => ({
    title, tests: ['recovery-desktop', 'recovery-mobile'].map(projectName => {
      const row = rows.find(item => item.title === title && item.projectName === projectName)
      return { projectName, results: [{ status: 'passed', attachments: row.attachments }] }
    }),
  }))
  writeJson(resolve(browserRoot, 'report.json'), { suites: [{ title: 'investigation-capture.spec.mjs', specs }] })
}

export const processAdapter = (calls, options) => (command, args, execOptions) => {
  calls.push({ command, args: [...args], cwd: execOptions?.cwd, env: { ...execOptions?.env } })
  writeStage3Report(options); return Buffer.from('')
}
