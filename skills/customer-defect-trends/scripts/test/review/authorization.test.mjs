import { describe, expect, it } from 'vitest'
import {
  canAutoAccept,
  carryForward,
  isAuthorizationValid,
  validateAuthorization,
} from '../../lib/review/authorization.mjs'
import { AUTHORIZATION_SCHEMA_VERSION } from '../../lib/review/schema.mjs'

const NOW = '2026-09-07T00:00:00.000Z'
const LATER = '2026-12-01T00:00:00.000Z'

const validAuth = (overrides = {}) => ({
  schemaVersion: AUTHORIZATION_SCHEMA_VERSION,
  owner: 'qa-policy',
  authorizedAt: '2026-09-01T00:00:00.000Z',
  expiresAt: LATER,
  nextCheckpointAt: '2026-10-01T00:00:00.000Z',
  snapshotId: 'snap-1',
  populationDigest: 'pop-1',
  fields: ['deliverySurface', 'capability', 'rca'],
  groups: ['rca:missed-test'],
  evidenceVersion: 'ev-1',
  classifierVersion: 'clf-1',
  rubricVersion: 'rub-1',
  policyVersion: 'pol-1',
  auditReceiptId: 'aud-1',
  errorBudgetLineage: ['attempt-1'],
  exclusions: [],
  stopRules: ['drift'],
  ...overrides,
})

const classified = (overrides = {}) => ({
  snapshotId: 'snap-1',
  outcome: 'classified',
  sourceBundleDigest: 'bundle-1',
  evidenceVersion: 'ev-1',
  classifierVersion: 'clf-1',
  rubricVersion: 'rub-1',
  policyVersion: 'pol-1',
  gatesPass: true,
  proposed: {
    rca: {
      value: 'missed-test',
      confidence: { provisionalScore: 0.99, sampleCount: 12 },
    },
  },
  ...overrides,
})

describe('validateAuthorization', () => {
  it('accepts the exact authorization object and rejects extra keys', () => {
    expect(validateAuthorization(validAuth()).schemaVersion).toBe(AUTHORIZATION_SCHEMA_VERSION)
    expect(() => validateAuthorization(validAuth({ extra: true }))).toThrow(/unexpected/i)
  })
})

describe('canAutoAccept', () => {
  it('default canAutoAccept is false', () => {
    expect(canAutoAccept({})).toBe(false)
    expect(canAutoAccept({
      auth: null,
      field: 'rca',
      groupId: 'rca:missed-test',
      assessment: classified(),
      now: NOW,
    })).toBe(false)
  })

  it('REV-01 High model score with insufficient historical evidence → ineligible for automatic acceptance (canAutoAccept false)', () => {
    expect(canAutoAccept({
      auth: validAuth(),
      field: 'rca',
      groupId: 'rca:missed-test',
      assessment: classified({
        outcome: 'insufficient_evidence',
        gatesPass: false,
        proposed: {
          rca: {
            value: 'missed-test',
            confidence: { provisionalScore: 0.99, sampleCount: 1, auditTargetStatus: 'uncalibrated' },
          },
        },
      }),
      now: NOW,
    })).toBe(false)
  })

  it('authorization missing/expired/snapshot-mismatch cannot auto-accept', () => {
    const args = {
      field: 'rca',
      groupId: 'rca:missed-test',
      assessment: classified(),
      now: NOW,
    }
    expect(canAutoAccept({ ...args, auth: validAuth({ expiresAt: '2026-09-01T00:00:00.000Z' }) })).toBe(false)
    expect(canAutoAccept({ ...args, auth: validAuth({ snapshotId: 'snap-other' }) })).toBe(false)
    expect(isAuthorizationValid(validAuth(), { now: LATER, snapshotId: 'snap-1' })).toBe(false)
    expect(isAuthorizationValid(validAuth(), { now: NOW, snapshotId: 'snap-other' })).toBe(false)
    expect(isAuthorizationValid(validAuth(), { now: NOW, snapshotId: 'snap-1' })).toBe(true)
    expect(canAutoAccept({ ...args, auth: validAuth() })).toBe(true)
  })
})

describe('carryForward', () => {
  it('digest carry-forward only when value + evidence + policy versions match', () => {
    const previousDecision = Object.freeze({
      field: 'rca',
      value: 'missed-test',
      sourceBundleDigest: 'bundle-1',
      evidenceVersion: 'ev-1',
      classifierVersion: 'clf-1',
      rubricVersion: 'rub-1',
      policyVersion: 'pol-1',
    })
    const auth = validAuth()
    expect(carryForward({
      previousDecision,
      assessment: classified(),
      auth,
      now: NOW,
    })).toBe(true)
    expect(carryForward({
      previousDecision,
      assessment: classified({ sourceBundleDigest: 'bundle-2' }),
      auth,
      now: NOW,
    })).toBe(false)
    expect(carryForward({
      previousDecision,
      assessment: classified({ policyVersion: 'pol-2' }),
      auth,
      now: NOW,
    })).toBe(false)
    expect(carryForward({
      previousDecision,
      assessment: classified({
        proposed: { rca: { value: 'no-test', confidence: { provisionalScore: 0.99 } } },
      }),
      auth,
      now: NOW,
    })).toBe(false)
    expect(carryForward({
      previousDecision: { ...previousDecision, conflict: true },
      assessment: classified(),
      auth,
      now: NOW,
    })).toBe(false)
  })
})
