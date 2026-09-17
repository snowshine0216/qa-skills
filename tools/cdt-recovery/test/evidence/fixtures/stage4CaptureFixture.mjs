import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const LIVE_URL = 'http://127.0.0.1:4320/'
export const ISOLATED_URL = 'http://127.0.0.1:59993/'
export const SERVED_HTML = '<!doctype html><title>served-from-http-s4</title>'
export const SERVED_SHA = createHash('sha256').update(SERVED_HTML).digest('hex')
export const CANDIDATE_REVISION = 'candidate-rev-stage4'
export const PILOT_KEYS = Object.freeze([
  'BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942',
])
export const SOURCE_FAMILIES = Object.freeze([
  'portal-plan', 'confluence-page', 'xmind-attachment', 'planner-plan', 'execution-source',
])
export const STAGE4_JOURNEYS = Object.freeze([
  'S4-CASE-MATRIX@recovery-desktop', 'S4-RELEASE-MATRIX@recovery-desktop',
  'S4-CASE-MATRIX@recovery-mobile', 'S4-RELEASE-MATRIX@recovery-mobile',
])
export const QUEUE_CONTEXT = Object.freeze({
  snapshotId: 'snap-1', reviewRevision: 3, lineageRevision: 'lin-1',
  featureRelease: null, bundleVersion: null, caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})
const sha = value => createHash('sha256').update(value).digest('hex')
const pin = key => ({ caseRevision: sha(`rev:${key}`), artifactDigest: sha(`art:${key}`) })
export const CASE_PINS = Object.freeze(Object.fromEntries(PILOT_KEYS.map(key => [key, pin(key)])))
export const TEST_PINS = Object.freeze(Object.fromEntries(PILOT_KEYS.map(key => [key, {
  lookupDigest: sha(`lookup:${key}`), requirementDigest: sha(`req:${key}`),
  attemptDigest: sha(`attempt:${key}`), cellDigest: sha(`cell:${key}`),
  displayedAssertion: 'CHK-01', originalAttemptId: `att-${key}`, originalCheckId: 'CHK-01',
  receiptIds: [sha(`receipt:${key}`)], sourceLocators: [`locator:${key}`],
  sourceDigests: [sha(`src:${key}`)],
}])))
export const RELEASE_BUNDLE_PINS = Object.freeze({
  release: '25.11', version: 'bundle-1', digest: sha('release-bundle:bundle-1'),
})
export const ASSET_SET = Object.freeze({
  index: { path: '/', sha256: SERVED_SHA },
  scripts: [
    { path: '/investigation/events.mjs', sha256: sha('investigation-events') },
    { path: '/investigation/render.mjs', sha256: sha('investigation-render') },
    { path: '/test-evidence/matrix.mjs', sha256: sha('matrix-js') },
  ],
  styles: [
    { path: '/investigation/investigation.css', sha256: sha('investigation-css') },
    { path: '/test-evidence/matrix.css', sha256: sha('matrix-css') },
  ],
})
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value)}\n`)
const viewport = project => project === 'recovery-desktop'
  ? { width: 1440, height: 1000 } : { width: 390, height: 844 }

export function familyRow(key, family) {
  const unavailable = key === 'BCFR-4871' && family === 'confluence-page'
  return {
    family, receiptId: sha(`receipt:${key}:${family}`), digest: sha(`family:${key}:${family}`),
    status: unavailable ? 'historical-version-unavailable' : 'captured',
    nextAction: unavailable ? 'retrieve-confluence-page' : null,
  }
}

export function acquisitionFor(key) {
  const families = Object.fromEntries(SOURCE_FAMILIES.map(family => [family, familyRow(key, family)]))
  return {
    caseKey: key, receiptIds: [sha(`receipt:${key}`), ...SOURCE_FAMILIES.map(family => families[family].receiptId)],
    originalHashes: Object.values(families).map(row => row.digest),
    budget: { configured: { requestCeiling: 120, elapsedMs: 900000 }, used: { requestCount: 4, elapsedMs: 40 } },
    inspectedScope: [...SOURCE_FAMILIES], skippedScope: [], nextAction: key === 'BCFR-4871' ? 'retrieve-confluence-page' : null,
    families, outcome: key === 'BCFR-4871' ? 'bounded-search-incomplete' : 'captured',
    attemptsCount: key === 'BCFR-4871' ? 0 : 2, certifiedNoTesting: false, certifiedCompleteSearch: false,
  }
}

export function dispositions() {
  return [
    { kind: 'applicable', caseKey: 'BCIN-6936', memberId: 'CHK-01', originalApplicability: 'applicable', originalIdentity: { id: 'CHK-01' } },
    { kind: 'later', caseKey: 'BCIN-6936', sourceId: 'BCIN-9122', label: '26.09', originalApplicability: 'later', synthetic: false, originalIdentity: { id: 'a-later-26.09', version: '26.09' } },
    { kind: 'unrelated', caseKey: 'BCIN-6968', memberId: 'CHK-unrelated', originalApplicability: 'unrelated', originalIdentity: { id: 'unrelated-1' } },
    { kind: 'missing-identity', caseKey: 'BCDA-8065', memberId: 'chk-unknown', originalApplicability: 'missing-identity', originalIdentity: null },
    { kind: 'unavailable', caseKey: 'BCFR-4871', receiptId: sha('receipt:BCFR-4871:confluence-page'), nextSource: 'retrieve-confluence-page', displayedText: 'bounded receipt: confluence listing truncated', originalApplicability: 'unavailable' },
  ]
}

export const ORIGINAL_NEGATIVE = Object.freeze({
  sourceId: 'BCIN-9122', label: '26.09', synthetic: false, liveOriginal: false,
  identity: { kind: 'execution-source', id: 'a-later-26.09', version: '26.09' },
})

function matrixEntry(kind) {
  const cellIds = ['cell-a', 'cell-b']
  return {
    kind, context: { featureRelease: '25.11', bundleVersion: 'bundle-1', caseRevision: null },
    caseRefs: PILOT_KEYS.map(caseKey => ({ caseKey, caseRevision: CASE_PINS[caseKey].caseRevision })),
    cellIds, memberIds: [...cellIds], bodyHash: sha(`matrix:${kind}`),
    visibleScope: { evidenceScopeId: sha('scope-25.11'), membersExposed: true },
    evidenceScopeId: sha('scope-25.11'), caseKeys: [...PILOT_KEYS],
  }
}

export function evidenceIndex(outputRoot) {
  return {
    schema: 'cdt-s4-evidence-index/v1',
    cases: Object.fromEntries(PILOT_KEYS.map(key => [key, {
      runId: 'run-fixture', receiptIds: acquisitionFor(key).receiptIds,
      locators: [{ kind: 'acquisition-ledger', path: resolve(outputRoot, 'ledgers', `${key}.json`) }],
      familyLocators: Object.fromEntries(SOURCE_FAMILIES.map(family => [family, {
        path: resolve(outputRoot, 'families', key, `${family}.json`),
      }])),
    }])),
  }
}

export const expectedIdentity = outputRoot => ({
  candidateRevision: CANDIDATE_REVISION, staticSha: SERVED_SHA,
  assetSet: { ...ASSET_SET, scripts: ASSET_SET.scripts.map(row => ({ ...row })), styles: ASSET_SET.styles.map(row => ({ ...row })) },
  snapshotId: 'snap-1', bundleVersion: 'bundle-1', reviewRevision: 3,
  originContext: { ...QUEUE_CONTEXT }, queueContext: { ...QUEUE_CONTEXT },
  casePins: Object.fromEntries(PILOT_KEYS.map(key => [key, { ...CASE_PINS[key] }])),
  testEvidencePins: Object.fromEntries(PILOT_KEYS.map(key => [key, { ...TEST_PINS[key] }])),
  releaseBundlePins: { ...RELEASE_BUNDLE_PINS }, evidenceIndex: evidenceIndex(outputRoot),
})

function hierarchy() {
  return {
    queue: true, nodeIds: ['customer', 'change', 'artifact', 'tests', 'investigation', 'action'],
    supportingEvidence: true, proposedAction: true, topSummary: false, healthStrip: false, populationStat: false,
  }
}

export function journeyEvidence(id, project) {
  const title = id.split('@')[0]
  const actions = ['open-declared-url', 'open-origins', 'select-report-build-25.12', 'open-investigation',
    'inspect-hierarchy', title === 'S4-CASE-MATRIX' ? 'open-case-matrix' : 'open-release-matrix']
    .map(action => ({ action, result: 'observed' }))
  return {
    schema: 'cdt-stage4-journey/v1', journeyId: id, actions, primaryDeepLinked: false,
    layout: { viewport: viewport(project), documentOverflow: false, bodyOverflow: false },
    servedAssets: { ...ASSET_SET, scripts: ASSET_SET.scripts.map(row => ({ ...row })), styles: ASSET_SET.styles.map(row => ({ ...row })) },
    hierarchy: hierarchy(),
    referenceComparison: { source: 'frozen-reference', sha256: sha('reference'), currentProductionC: true, hierarchy: hierarchy() },
    casePins: Object.fromEntries(PILOT_KEYS.map(key => [key, { ...CASE_PINS[key] }])),
    testEvidencePins: Object.fromEntries(PILOT_KEYS.map(key => [key, { ...TEST_PINS[key] }])),
    matrixPins: { 'case-entry': matrixEntry('case-entry'), 'release-entry': matrixEntry('release-entry') },
    historicalDispositions: dispositions(), acquisitionEvidence: Object.fromEntries(PILOT_KEYS.map(key => [key, acquisitionFor(key)])),
    originalNegative: { ...ORIGINAL_NEGATIVE, identity: { ...ORIGINAL_NEGATIVE.identity } },
    releaseBundlePins: { ...RELEASE_BUNDLE_PINS }, liveAcceptanceClaim: false, realInstanceAcceptance: false,
    packetBodyDigests: Object.fromEntries(PILOT_KEYS.map(key => [key, sha(`body:${key}`)])),
    queue: { context: { ...QUEUE_CONTEXT }, keys: [...PILOT_KEYS] },
    apiHashes: { manager: sha('api-manager'), queue: sha('api-queue'), case: sha('api-case'), matrix: sha('api-matrix') },
  }
}

export function writeLedgers(outputRoot) {
  mkdirSync(resolve(outputRoot, 'ledgers'), { recursive: true })
  for (const key of PILOT_KEYS) {
    writeJson(resolve(outputRoot, 'ledgers', `${key}.json`), acquisitionFor(key))
    for (const family of SOURCE_FAMILIES) {
      const dir = resolve(outputRoot, 'families', key)
      mkdirSync(dir, { recursive: true })
      writeJson(resolve(dir, `${family}.json`), familyRow(key, family))
    }
  }
}

export async function tempPrimary({ mutateIdentity } = {}) {
  const mainRoot = await mkdtemp(join(tmpdir(), 'cdt-s4-capture-'))
  const outputRoot = resolve(mainRoot, 'output/customer-defect-trends/recovery/s4')
  mkdirSync(outputRoot, { recursive: true })
  writeLedgers(outputRoot)
  const identity = mutateIdentity ? mutateIdentity(expectedIdentity(outputRoot)) : expectedIdentity(outputRoot)
  const identityPath = resolve(outputRoot, 'capture-identity.json')
  await writeFile(identityPath, `${JSON.stringify(identity, null, 2)}\n`)
  return { mainRoot, outputRoot, identityPath, identity }
}

export function writeJourneyFiles(dir, id, url, mutate = value => value) {
  mkdirSync(dir, { recursive: true })
  const title = id.split('@')[0]
  const projectName = id.endsWith('desktop') ? 'recovery-desktop' : 'recovery-mobile'
  const paths = Object.fromEntries(['trace', 'png', 'html', 'manager', 'queue', 'case', 'matrix', 'served', 'assets', 'journey']
    .map(name => [name, join(dir, `${name}.${name === 'png' ? 'png' : name === 'html' ? 'html' : name === 'trace' ? 'zip' : 'json'}`)]))
  writeFileSync(paths.trace, `trace:${id}`); writeFileSync(paths.png, `png:${id}`)
  writeFileSync(paths.html, `<html>${id}</html>`)
  writeJson(paths.manager, { snapshotId: 'snap-1', bundleVersion: 'bundle-1', reviewRevision: 3 })
  writeJson(paths.queue, { context: { ...QUEUE_CONTEXT }, rows: PILOT_KEYS.map(caseKey => ({ caseKey, ...CASE_PINS[caseKey] })) })
  writeJson(paths.case, { caseKey: 'BCIN-6936', context: { ...QUEUE_CONTEXT, caseRevision: CASE_PINS['BCIN-6936'].caseRevision } })
  writeJson(paths.matrix, { schemaVersion: 'customer-defect-trends-test-matrix/v1', context: { featureRelease: '25.11' }, matrix: { cells: [{ cellId: 'cell-a' }, { cellId: 'cell-b' }] } })
  writeJson(paths.served, { staticSha: SERVED_SHA, candidateRevision: CANDIDATE_REVISION, source: 'http-get', url })
  writeJson(paths.assets, ASSET_SET)
  writeJson(paths.journey, mutate(journeyEvidence(id, projectName)))
  const attachments = [
    ['trace', paths.trace], ['reviewed-html', paths.html], ['manager-api', paths.manager],
    ['queue-api', paths.queue], ['case-api', paths.case], ['matrix-api', paths.matrix],
    ['served-identity', paths.served], ['served-assets', paths.assets], ['journey-evidence', paths.journey],
  ].map(([name, path]) => ({ name, path }))
  return { title, projectName, files: paths, attachments }
}

export function writeStage4Report({ outputRoot, url, mutate }) {
  const browserRoot = resolve(outputRoot, 'playwright'); const artifacts = resolve(browserRoot, 'artifacts')
  mkdirSync(artifacts, { recursive: true })
  const rows = STAGE4_JOURNEYS.map((id, index) => writeJourneyFiles(
    join(artifacts, `j${index}`), id, url, value => mutate?.(value, id) ?? value,
  ))
  const specs = ['S4-CASE-MATRIX', 'S4-RELEASE-MATRIX'].map(title => ({
    title, tests: ['recovery-desktop', 'recovery-mobile'].map(projectName => {
      const row = rows.find(item => item.title === title && item.projectName === projectName)
      return { projectName, results: [{ status: 'passed', attachments: row.attachments }] }
    }),
  }))
  writeJson(resolve(browserRoot, 'report.json'), { suites: [{ title: 'applicability-capture.spec.mjs', specs }] })
}

export const processAdapter = (calls, options) => (command, args, execOptions) => {
  calls.push({ command, args: [...args], cwd: execOptions?.cwd, env: { ...execOptions?.env } })
  writeStage4Report(options); return Buffer.from('')
}
