import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { readStage7CaptureEvidence } from '../../scripts/lib/evidence/stage7Journeys.mjs'

const HASH = 'a'.repeat(64)
const inlineJson = (name, value) => ({
  name,
  contentType: 'application/json',
  body: Buffer.from(`${JSON.stringify(value)}\n`).toString('base64'),
})

async function fixture() {
  const root = await mkdtemp(`${tmpdir()}/cdt-stage7-reader-`)
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const paths = {
    trace: resolve(root, 'trace.zip'),
    png: resolve(root, 'capture.png'),
    journey: resolve(root, 'journey-evidence.json'),
    findings: resolve(root, 'findings-api.json'),
  }
  await Promise.all([
    writeFile(paths.trace, 'trace'), writeFile(paths.png, 'png'),
    writeFile(paths.journey, JSON.stringify({ observations: [{ claimId: 'journey-complete', matched: true }] })),
    writeFile(paths.findings, JSON.stringify({
      readiness: {
        sourceObservations: { status: 'captured', reason: null },
        associations: { status: 'captured', reason: 'measured-empty' },
        caseMechanisms: { status: 'not-collected', reason: 'source-unavailable' },
      },
      sourceObservations: [{ findingId: 'source:1' }], associations: [], caseMechanisms: [],
    })),
  ])
  return { root, paths }
}

function read(paths, attachments) {
  return readStage7CaptureEvidence({
    title: 'J-END-06', projectName: 'recovery-desktop',
    testResult: {
      status: 'passed',
      attachments: [{ name: 'trace', path: paths.trace }, ...attachments],
    },
    readFile: readFileSync,
  })
}

function stage7Evidence(overrides = {}) {
  const identityObservation = {
    staticSha: HASH, snapshotId: 'snapshot-s7', bundleVersion: 'bundle-s7',
    reviewRevision: 7, candidateRevision: 'candidate-s7', status: 'captured',
  }
  return {
    schema: 'cdt-stage7-journey-evidence/v1', journeyId: 'J-END-06',
    captureMode: 'live', targetUrl: 'http://127.0.0.1:4320/',
    api: { manager: { snapshotId: 'snapshot-s7', bundleVersion: 'bundle-s7', reviewRevision: 7, candidateRevision: 'candidate-s7' } },
    observations: [], identityObservation,
    ...overrides,
  }
}

test('retains exact inline Stage7 readiness and file-backed fallback evidence', async () => {
  const { paths } = await fixture()
  const observations = [
    { source: 'origins', status: 'captured' },
    { source: 'findings.associations', status: 'captured', reason: 'measured-empty' },
    { source: 'prevention', status: 'not-collected', reason: 'source-unavailable' },
  ]
  const identityObservation = {
    staticSha: HASH, snapshotId: 'snapshot-s7', bundleVersion: 'bundle-s7',
    reviewRevision: 7, candidateRevision: null, status: 'not-collected',
  }
  const stage7 = stage7Evidence({
    api: { manager: { candidateRevision: null }, investigation: { associations: [] } },
    observations, identityObservation,
  })
  const served = {
    staticSha: 'b'.repeat(64), snapshotId: 'legacy-snapshot', bundleVersion: 'legacy-bundle',
    reviewRevision: 99, candidateRevision: 'legacy-candidate',
  }
  const result = read(paths, [
    { name: 'journey-evidence', path: paths.journey },
    { name: 'findings-api', path: paths.findings },
    inlineJson('stage7-journey-evidence', stage7),
    inlineJson('served-identity', served),
  ])

  expect(result.observations).toEqual([
    { journeyId: 'J-END-06@recovery-desktop' }, ...observations, identityObservation,
    { claimId: 'journey-complete', matched: true },
    { source: 'findings.sourceObservations', status: 'captured', reason: null },
    { source: 'findings.caseMechanisms', status: 'not-collected', reason: 'source-unavailable' },
  ])
  expect(result.identity).toEqual({
    staticSha: HASH, snapshotId: 'snapshot-s7', bundleVersion: 'bundle-s7',
    reviewRevision: 7, candidateRevision: null,
  })
  expect(result.artifacts.filter(({ kind }) => kind === 'api-json').map(({ path }) => path))
    .toEqual([paths.journey, paths.findings, resolve(paths.trace, '../stage7-journey-evidence.json')])
  expect(JSON.parse(readFileSync(resolve(paths.trace, '../stage7-journey-evidence.json'), 'utf8'))).toEqual(stage7)
})

test('measured empty readiness stays captured and is not relabelled not-collected', async () => {
  const { paths } = await fixture()
  const result = read(paths, [
    { name: 'findings-api', path: paths.findings },
    inlineJson('stage7-journey-evidence', stage7Evidence()),
  ])
  expect(result.observations).toContainEqual({
    source: 'findings.associations', status: 'captured', reason: 'measured-empty',
  })
  expect(result.observations.find(({ source }) => source === 'findings.associations')?.status)
    .not.toBe('not-collected')
})

test('missing or malformed Stage7 capture evidence is rejected without fabricating an artifact', async () => {
  const { paths } = await fixture()
  expect(() => read(paths, [])).toThrow('Missing Stage7 capture evidence')
  expect(() => read(paths, [{
    name: 'stage7-journey-evidence', contentType: 'application/json',
    body: Buffer.from('{broken').toString('base64'),
  }])).toThrow()
  expect(existsSync(resolve(paths.trace, '../stage7-journey-evidence.json'))).toBe(false)
})

test.each([
  ['wrong schema', { schema: 'cdt-stage7-journey-evidence/v0' }],
  ['wrong journey', { journeyId: 'J-END-08' }],
  ['non-array observations', { observations: {} }],
  ['invalid observation', { observations: [{ source: 'origins' }] }],
  ['invalid identity observation', { identityObservation: { candidateRevision: null, status: 'captured' } }],
  ['missing raw manager', { api: {} }],
])('rejects %s Stage7 evidence', async (_label, override) => {
  const { paths } = await fixture()
  expect(() => read(paths, [inlineJson('stage7-journey-evidence', stage7Evidence(override))]))
    .toThrow('Invalid Stage7 capture evidence')
})

test.each(['staticSha', 'snapshotId', 'bundleVersion', 'reviewRevision', 'candidateRevision'])
('rejects raw manager disagreement for %s', async (field) => {
  const { paths } = await fixture()
  const evidence = stage7Evidence()
  const disagreement = field === 'reviewRevision' ? 8 : field === 'staticSha' ? 'b'.repeat(64) : `other-${field}`
  const api = { ...evidence.api, manager: { ...evidence.api.manager, [field]: disagreement } }
  expect(() => read(paths, [inlineJson('stage7-journey-evidence', { ...evidence, api })]))
    .toThrow('Invalid Stage7 capture evidence')
})
