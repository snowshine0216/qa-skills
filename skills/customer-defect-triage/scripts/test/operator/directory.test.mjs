import { describe, expect, it } from 'vitest'
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { validateOperatorDirectory } from '../../lib/operator/directory.mjs'
import {
  ALLOWED_ROLES, DIRECTORY_PATH, XUYIN_ACCOUNT_ID, expectedAccountIds, expectedOperators,
} from './fixtures.mjs'

describe('operator directory', () => {
  it('validates the approved twelve identities in roster order', () => {
    const loaded = validateOperatorDirectory(directory)

    expect(loaded.schemaVersion).toBe('customer-defect-triage/operator-directory/v1')
    expect(loaded.operators).toEqual(expectedOperators)
    expect(loaded.operators.map((row) => row.accountId)).toEqual(expectedAccountIds)
    expect(loaded.operators.every((row) => row.enabled)).toBe(true)
    expect(loaded.operators.find((row) => row.accountId === XUYIN_ACCOUNT_ID).roles)
      .toEqual(['recorded_operator', 'triage_lead'])
    expect(loaded.operators.filter((row) => row.accountId !== XUYIN_ACCOUNT_ID)
      .every((row) => canonicalJson(row.roles) === canonicalJson(['recorded_operator']))).toBe(true)
    expect(roster.candidates.map((row) => row.candidateName))
      .toEqual(loaded.operators.map((row) => row.displayName))
    expect(DIRECTORY_PATH).toBe('skills/customer-defect-triage/config/operator-directory.json')
    expect(ALLOWED_ROLES).toEqual(['recorded_operator', 'triage_lead'])
  })

  it('derives version from the operators payload only', () => {
    const loaded = validateOperatorDirectory(directory)
    const operatorsHash = sha256(canonicalJson(expectedOperators))
    const wholeFileHash = sha256(canonicalJson(directory))

    expect(loaded.version).toBe(operatorsHash)
    expect(directory.version).toBe(operatorsHash)
    expect(wholeFileHash).not.toBe(operatorsHash)
    expect(() => validateOperatorDirectory({ ...directory, version: wholeFileHash }))
      .toThrow(/version/i)
  })
})
