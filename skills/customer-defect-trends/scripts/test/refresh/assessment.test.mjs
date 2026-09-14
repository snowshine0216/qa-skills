import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { assessRecord } from '../../lib/classification/assess.mjs'
import { sourceBundleDigest } from '../../lib/classification/digest.mjs'
import { ASSESSMENT_SCHEMA_VERSION } from '../../lib/classification/schema.mjs'
import { readRecord, writeRecord } from '../../lib/record/persist.mjs'
import { emptyOverlay } from '../../lib/record/schema.mjs'
import { humanOverlayFromRecord } from '../../lib/refresh/assess.mjs'
import { unknownLookup } from '../../lib/refresh/evidenceWrite.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { readCurrent } from '../../lib/refresh/pointer.mjs'
import { assessmentPath, evidencePath, snapshotDir } from '../../lib/refresh/store.mjs'
import {
  adjacentCoverageLookup,
  exactUnexecutedLookup,
  lookupFixture,
  matchingCitation,
  sourceIdentity,
} from '../classification/fixtures/lookup.mjs'
import { DRAFT_SCHEMA_VERSION } from '../../lib/overlay/draftSchema.mjs'
import { baseRefresh, fixtureIssueKeys, incrementingNow, tempRoot } from './harness.mjs'

const dirs = []
const outputRoot = () => tempRoot(dirs)
const KEY = 'BCFR-S001'
const VERSIONS = Object.freeze({
  classifierVersion: 'customer-defect-trends-classifier/v1',
  promptVersion: 'none',
  rubricVersion: 'customer-defect-trends-rubric/v1',
  policyVersion: 'customer-defect-trends-policy/v1',
})

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const sidecarKeys = (dir) => {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => name.endsWith('.json')).map((name) => name.replace(/\.json$/, '')).sort()
}

const classifiedProposal = (lookup, rcaValue, gist) => {
  const identity = lookup.sources[0].identity
  return {
    deliverySurface: { values: ['Library-Report'], evidenceIds: [identity.id] },
    capability: { values: ['export'], evidenceIds: [identity.id] },
    rca: {
      value: rcaValue,
      gist,
      alternatives: [],
      evidenceIds: [identity.id],
    },
    citations: [matchingCitation(identity)],
    supportedClasses: [rcaValue],
  }
}

const assessAll = ({ records, lookups, snapshotId, classified = {} }) => records.map((record) => {
  const lookup = lookups[record.key]
  const extra = classified[record.key]
  return assessRecord({
    key: record.key,
    snapshotId,
    lookup,
    proposal: extra?.proposal ?? {},
    versions: VERSIONS,
  })
})

const lookupsFor = (lookupByKey, cutoffAt) => ({ key }) => (
  lookupByKey[key] ?? unknownLookup({ key, cutoffAt })
)

const stampRca = async (root, snapshotId, rcaClass, gist, acceptedAt) => {
  const staging = snapshotDir(root, snapshotId)
  const record = await readRecord(staging, KEY)
  await writeRecord(staging, {
    ...record,
    rcaClass,
    rcaGist: gist,
    overlay: { ...record.overlay, rcaAcceptedAt: acceptedAt },
  })
}

describe('humanOverlayFromRecord', () => {
  it('maps independently accepted overlay fields and ignores unset stamps', () => {
    expect(humanOverlayFromRecord({
      deliverySurface: ['Library-Report'],
      capability: ['export'],
      rcaClass: 'missed-test',
      overlay: {
        deliverySurfaceAcceptedAt: null,
        capabilityAcceptedAt: null,
        rcaAcceptedAt: '2026-08-01T00:00:00.000Z',
      },
    })).toEqual({
      rca: { value: 'missed-test', acceptedAt: '2026-08-01T00:00:00.000Z' },
    })
  })
})

describe('runRefresh assessment integration', () => {
  it('default fixture runRefresh writes one evidence and assessment sidecar per active key and completes', async () => {
    const root = outputRoot()
    const result = await runRefresh(baseRefresh(root))
    expect(result.fullRefreshComplete).toBe(true)
    expect(result.assessmentIntegrated).toBe(true)
    expect(result.assessmentStatus).toBe('complete')
    expect(result.refreshStatus).toBe('published')
    const staging = snapshotDir(root, result.snapshotId)
    const keys = [...fixtureIssueKeys()].sort()
    expect(sidecarKeys(join(staging, 'evidence'))).toEqual(keys)
    expect(sidecarKeys(join(staging, 'assessments'))).toEqual(keys)
    const evidence = await readJson(evidencePath(staging, KEY))
    expect(evidence.evidenceStatus).toBe('unknown')
    expect(evidence.unknown.reason).toBe('missing-feature-id')
    const assessment = await readJson(assessmentPath(staging, KEY))
    expect(assessment.schemaVersion).toBe(ASSESSMENT_SCHEMA_VERSION)
    expect(assessment.outcome).toBe('insufficient_evidence')
    expect(assessment.classifierVersion).toBe(VERSIONS.classifierVersion)
    expect(assessment.promptVersion).toBe(VERSIONS.promptVersion)
    const current = await readCurrent(root)
    expect(current.fullRefreshComplete).toBe(true)
    expect(current.assessmentStatus).toBe('complete')
    expect(current.assessmentIntegrated).toBe(true)
    expect(result.records.every((record) => (
      JSON.stringify(record.overlay) === JSON.stringify(emptyOverlay())
    ))).toBe(true)
  })

  it('empty or missing assessment batch cannot publish CURRENT', async () => {
    const root = outputRoot()
    const now = incrementingNow()
    const first = await runRefresh(baseRefresh(root, { now }))
    const before = readFileSync(join(root, 'CURRENT.json'), 'utf8')
    await expect(runRefresh(baseRefresh(root, { now, assessments: [] })))
      .rejects.toThrow(/missing/)
    expect(readFileSync(join(root, 'CURRENT.json'), 'utf8')).toBe(before)
    expect((await readCurrent(root)).snapshotId).toBe(first.snapshotId)

    await expect(runRefresh(baseRefresh(root, {
      now,
      assessments: [assessRecord({
        key: KEY,
        snapshotId: 'foreign-snap',
        lookup: unknownLookup({ key: KEY, cutoffAt: '2026-09-07T12:00:00.000Z' }),
        proposal: {},
        versions: VERSIONS,
      })],
    }))).rejects.toThrow(/missing|foreign|stale/)
    expect(readFileSync(join(root, 'CURRENT.json'), 'utf8')).toBe(before)
  })

  it('REF-01 Previously classified issue gains new RCA evidence keeps human class conflicted', async () => {
    const root = outputRoot()
    const now = incrementingNow()
    const firstLookup = adjacentCoverageLookup({ complaintKey: KEY })
    const secondLookup = exactUnexecutedLookup({ complaintKey: KEY })
    const first = await runRefresh(baseRefresh(root, {
      now,
      lookupEvidence: lookupsFor({ [KEY]: firstLookup }),
      assessRecords: (args) => assessAll({
        ...args,
        classified: {
          [KEY]: {
            proposal: classifiedProposal(
              firstLookup,
              'missed-test',
              'Adjacent export coverage omitted the filter permutation.',
            ),
          },
        },
      }),
    }))
    const firstAssessment = await readJson(assessmentPath(snapshotDir(root, first.snapshotId), KEY))
    expect(firstAssessment.proposed.rca.value).toBe('missed-test')
    await stampRca(
      root,
      first.snapshotId,
      'missed-test',
      'Human accepted missed-test.',
      '2026-08-01T00:00:00.000Z',
    )

    const second = await runRefresh(baseRefresh(root, {
      now,
      lookupEvidence: lookupsFor({ [KEY]: secondLookup }),
      assessRecords: (args) => assessAll({
        ...args,
        classified: {
          [KEY]: {
            proposal: classifiedProposal(
              secondLookup,
              'process-gap',
              'Exact planned scenario was never executed.',
            ),
          },
        },
      }),
    }))
    const staging = snapshotDir(root, second.snapshotId)
    const assessment = await readJson(assessmentPath(staging, KEY))
    expect(assessment.snapshotId).toBe(second.snapshotId)
    expect(assessment.sourceBundleDigest).not.toBe(firstAssessment.sourceBundleDigest)
    expect(assessment.proposed.rca.value).toBe('process-gap')
    const record = await readRecord(staging, KEY)
    expect(record.rcaClass).toBe('missed-test')
    expect(record.overlay.rcaAcceptedAt).toBe('2026-08-01T00:00:00.000Z')
    expect(second.decisions[KEY].rca.state).toBe('conflicted')
    expect(second.decisions[KEY].rca.effectiveValue).toBe('missed-test')
    expect(second.decisions[KEY].rca.currentlyVerified).toBe(false)
    expect(second.decisions[KEY].currentlyVerifiedFields).not.toContain('rca')
  })

  it('REF-07 Shared plan digest changes while Jira issue does not refresh the assessment', async () => {
    const root = outputRoot()
    const now = incrementingNow()
    const firstLookup = lookupFixture({
      complaintKey: KEY,
      identity: sourceIdentity({ digest: 'a'.repeat(64) }),
    })
    const secondLookup = lookupFixture({
      complaintKey: KEY,
      identity: sourceIdentity({ digest: 'b'.repeat(64) }),
    })
    expect(sourceBundleDigest(secondLookup)).not.toBe(sourceBundleDigest(firstLookup))
    const first = await runRefresh(baseRefresh(root, {
      now,
      lookupEvidence: lookupsFor({ [KEY]: firstLookup }),
    }))
    const firstAssessment = await readJson(assessmentPath(snapshotDir(root, first.snapshotId), KEY))
    const second = await runRefresh(baseRefresh(root, {
      now,
      lookupEvidence: lookupsFor({ [KEY]: secondLookup }),
    }))
    const assessment = await readJson(assessmentPath(snapshotDir(root, second.snapshotId), KEY))
    expect(second.snapshotId).not.toBe(first.snapshotId)
    expect(assessment.sourceBundleDigest).toBe(sourceBundleDigest(secondLookup))
    expect(assessment.sourceBundleDigest).not.toBe(firstAssessment.sourceBundleDigest)
    expect(existsSync(assessmentPath(snapshotDir(root, second.snapshotId), KEY))).toBe(true)
  })

  it('REF-10 Human-accepted class conflicts with fresh evidence without a stale verified label', async () => {
    const root = outputRoot()
    const now = incrementingNow()
    const firstLookup = adjacentCoverageLookup({ complaintKey: KEY })
    const secondLookup = exactUnexecutedLookup({ complaintKey: KEY })
    const first = await runRefresh(baseRefresh(root, {
      now,
      lookupEvidence: lookupsFor({ [KEY]: firstLookup }),
      assessRecords: (args) => assessAll({
        ...args,
        classified: {
          [KEY]: {
            proposal: classifiedProposal(
              firstLookup,
              'missed-test',
              'Adjacent export coverage omitted the filter permutation.',
            ),
          },
        },
      }),
    }))
    await stampRca(
      root,
      first.snapshotId,
      'missed-test',
      'Human accepted missed-test.',
      '2026-08-01T00:00:00.000Z',
    )
    const second = await runRefresh(baseRefresh(root, {
      now,
      lookupEvidence: lookupsFor({ [KEY]: secondLookup }),
      assessRecords: (args) => assessAll({
        ...args,
        classified: {
          [KEY]: {
            proposal: classifiedProposal(
              secondLookup,
              'process-gap',
              'Exact planned scenario was never executed.',
            ),
          },
        },
      }),
    }))
    const decision = second.decisions[KEY].rca
    expect(decision.state).toBe('conflicted')
    expect(decision.state).not.toBe('human_accepted')
    expect(decision.currentlyVerified).toBe(false)
    expect(decision.conflict).toEqual({
      prior: 'missed-test',
      candidate: 'process-gap',
      evidenceChanged: true,
    })
    expect(humanOverlayFromRecord(await readRecord(snapshotDir(root, second.snapshotId), KEY))).toEqual({
      rca: { value: 'missed-test', acceptedAt: '2026-08-01T00:00:00.000Z' },
    })
  })

  it('does not stamp overlay fields via automatic acceptance', async () => {
    const root = outputRoot()
    const lookup = adjacentCoverageLookup({ complaintKey: KEY })
    const result = await runRefresh(baseRefresh(root, {
      lookupEvidence: lookupsFor({ [KEY]: lookup }),
      assessRecords: (args) => assessAll({
        ...args,
        classified: {
          [KEY]: {
            proposal: classifiedProposal(
              lookup,
              'missed-test',
              'Adjacent export coverage omitted the filter permutation.',
            ),
          },
        },
      }),
    }))
    const record = await readRecord(snapshotDir(root, result.snapshotId), KEY)
    expect(record.overlay).toEqual(emptyOverlay())
    expect(record.rcaClass).toBeNull()
    expect(result.decisions[KEY].rca.state).not.toBe('auto_accepted')
  })

  it('haltForAssessment writes evidence and does not replace CURRENT', async () => {
    const root = outputRoot()
    const halted = await runRefresh(baseRefresh(root, { haltForAssessment: true }))
    expect(halted.fullRefreshComplete).toBe(false)
    expect(halted.assessmentIntegrated).toBe(false)
    expect(existsSync(join(root, 'CURRENT.json'))).toBe(false)
    const staging = snapshotDir(root, halted.snapshotId)
    expect(sidecarKeys(join(staging, 'evidence'))).toEqual([...fixtureIssueKeys()].sort())
    expect(existsSync(join(staging, 'assessments'))).toBe(false)
  })

  it('writes an assessment spawn manifest without overlay draft schema when requested', async () => {
    const root = outputRoot()
    await runRefresh(baseRefresh(root, { dispatchAssessment: true }))
    const manifestPath = join(root, 'spawn', 'assessment-drafter.json')
    expect(existsSync(manifestPath)).toBe(true)
    const text = readFileSync(manifestPath, 'utf8')
    expect(text).toContain(ASSESSMENT_SCHEMA_VERSION)
    expect(text).not.toContain(DRAFT_SCHEMA_VERSION)
    expect(JSON.parse(text).source_kind).toBe('customer-defect-trends-assessment')
  })
})
