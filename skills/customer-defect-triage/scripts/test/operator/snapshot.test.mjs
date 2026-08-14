import { describe, expect, it } from 'vitest'
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import { sha256 } from '../../lib/sha256.mjs'
import { operatorsVersion, validateOperatorDirectory } from '../../lib/operator/directory.mjs'
import {
  freezeOperatorSnapshot,
  operatorAttributionCopy,
  repairOperatorCommand,
  resumeOperatorCommand,
  startOperatorCommand,
} from '../../lib/operator/snapshot.mjs'
import { expectedOperators, XUYIN_ACCOUNT_ID } from './fixtures.mjs'

const pchen = expectedOperators[2].accountId
const yaolli = expectedOperators[0].accountId

const approvalFor = (loaded, bytes = JSON.stringify(directory)) => ({
  schemaVersion: 'customer-defect-triage/operator-directory-approval/v1',
  decision: 'approved',
  directoryPath: 'skills/customer-defect-triage/config/operator-directory.json',
  directoryVersion: loaded.version,
  directorySha256: sha256(bytes),
  enabledAccountIds: loaded.operators.filter((row) => row.enabled).map((row) => row.accountId),
  allowedRoles: ['recorded_operator', 'triage_lead'],
  reviewedBy: 'xuyin',
  approvedAt: '2026-08-14T00:00:00.000Z',
})

const withOperators = (loaded, operators) => validateOperatorDirectory({
  schemaVersion: loaded.schemaVersion,
  version: operatorsVersion(operators),
  operators,
})

describe('operator snapshots', () => {
  it('freezes a server-derived snapshot and rejects browser names', () => {
    const loaded = validateOperatorDirectory(directory)
    const approval = approvalFor(loaded)
    const snapshot = freezeOperatorSnapshot({
      directory: loaded, approval, directoryBytes: JSON.stringify(directory),
      accountId: XUYIN_ACCOUNT_ID,
    })

    expect(snapshot).toEqual({
      accountId: XUYIN_ACCOUNT_ID,
      displayName: 'xuyin',
      directoryVersion: loaded.version,
      source: 'self_selected',
      verified: false,
    })
    expect(operatorAttributionCopy(snapshot))
      .toBe('Recorded operator: xuyin (self-selected; unauthenticated)')
    expect(operatorAttributionCopy(snapshot)).not.toMatch(/assigned by|performed by|authenticated user/i)
    expect(() => freezeOperatorSnapshot({
      directory: loaded, approval, directoryBytes: JSON.stringify(directory),
      accountId: XUYIN_ACCOUNT_ID, displayName: 'browser-supplied',
    })).toThrow(/display name/i)
  })

  it('rejects disabled, unknown, and stale identities for new commands', () => {
    const loaded = validateOperatorDirectory(directory)
    const approval = approvalFor(loaded)
    const bytes = JSON.stringify(directory)
    const disabled = withOperators(loaded, loaded.operators.map((row) => (
      row.accountId === XUYIN_ACCOUNT_ID ? { ...row, enabled: false } : row
    )))
    const disabledBytes = JSON.stringify(disabled)

    expect(() => startOperatorCommand({}, {
      commandId: 'cmd-disabled', directory: disabled, approval: approvalFor(disabled, disabledBytes),
      directoryBytes: disabledBytes, accountId: XUYIN_ACCOUNT_ID,
    })).toThrow(/disabled/i)
    expect(() => startOperatorCommand({}, {
      commandId: 'cmd-unknown', directory: loaded, approval, directoryBytes: bytes,
      accountId: 'missing-operator',
    })).toThrow(/unknown/i)
    expect(() => startOperatorCommand({}, {
      commandId: 'cmd-stale', directory: loaded, approval, directoryBytes: bytes,
      accountId: XUYIN_ACCOUNT_ID, directoryVersion: '0'.repeat(64),
    })).toThrow(/stale/i)
    expect(() => startOperatorCommand({}, {
      commandId: 'cmd-unapproved', directory: loaded, approval: null,
      directoryBytes: bytes, accountId: XUYIN_ACCOUNT_ID,
    })).toThrow(/missing|unapproved|stale/i)
  })

  it('resumes the frozen snapshot after later removal and rejects substitution', () => {
    const loaded = validateOperatorDirectory(directory)
    const bytes = JSON.stringify(directory)
    const started = startOperatorCommand({}, {
      commandId: 'cmd-1', directory: loaded, approval: approvalFor(loaded, bytes),
      directoryBytes: bytes, accountId: yaolli,
    })
    const removed = withOperators(loaded, loaded.operators.filter((row) => row.accountId !== yaolli))
    const removedBytes = JSON.stringify(removed)

    const resumed = resumeOperatorCommand(started.store, { commandId: 'cmd-1' })
    expect(resumed.record.snapshot).toEqual(started.record.snapshot)
    expect(() => startOperatorCommand({}, {
      commandId: 'cmd-new', directory: removed, approval: approvalFor(removed, removedBytes),
      directoryBytes: removedBytes, accountId: yaolli,
    })).toThrow(/unknown|disabled/i)
    expect(() => resumeOperatorCommand(started.store, {
      commandId: 'cmd-1', accountId: pchen,
    })).toThrow(/substitut/i)
  })

  it('records a separate currently enabled repair operator', () => {
    const loaded = validateOperatorDirectory(directory)
    const bytes = JSON.stringify(directory)
    const started = startOperatorCommand({}, {
      commandId: 'cmd-repair', directory: loaded, approval: approvalFor(loaded, bytes),
      directoryBytes: bytes, accountId: XUYIN_ACCOUNT_ID,
    })
    const repaired = repairOperatorCommand(started.store, {
      commandId: 'cmd-repair', directory: loaded, approval: approvalFor(loaded, bytes),
      directoryBytes: bytes, accountId: pchen,
    })

    expect(repaired.record.snapshot).toEqual(started.record.snapshot)
    expect(repaired.record.repair).toMatchObject({
      accountId: pchen, displayName: 'pchen', source: 'self_selected', verified: false,
    })
    expect(repaired.record.repair.accountId).not.toBe(repaired.record.snapshot.accountId)
  })
})
