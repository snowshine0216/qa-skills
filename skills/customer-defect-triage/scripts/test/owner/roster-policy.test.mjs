import { readFile, rm } from 'node:fs/promises'
import { afterEach, describe, expect, it } from 'vitest'
import universe from '../../../config/qe-candidate-universe.json' with { type: 'json' }
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import {
  approveEligibleRoster,
  hashRosterPolicy,
  isRosterEligibleAt,
  loadEligibleRoster,
  rosterEligibilityAt,
} from '../../lib/owner/rosterPolicy.mjs'
import { CANDIDATE_ACCOUNT_IDS, CANDIDATE_ORDER } from './fixtures.mjs'
import { issueContext, validApproval, writeApproval } from './rosterFixtures.mjs'

const temps = []
afterEach(async () => {
  await Promise.all(temps.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

const loaded = () => loadEligibleRoster(roster)
const approved = (policy = loaded(), approval = validApproval({ policy, hashRosterPolicy })) =>
  approveEligibleRoster({ policy, approval })

describe('eligible roster policy', () => {
  it('records all twelve mappings and caveats without display names', () => {
    const policy = loaded()
    const byName = Object.fromEntries(policy.candidates.map((row) => [row.candidateName, row]))
    const universeByName = Object.fromEntries(universe.candidates.map((row) => [row.candidateName, row]))

    expect(policy.candidates.map(({ candidateName }) => candidateName)).toEqual([...CANDIDATE_ORDER])
    expect(policy.candidates.map(({ accountId }) => accountId)).toEqual(
      CANDIDATE_ORDER.map((name) => CANDIDATE_ACCOUNT_IDS[name]),
    )
    expect(CANDIDATE_ORDER.every((name) => byName[name].mappingCaveat === universeByName[name].mappingCaveat)).toBe(true)
    expect(byName.lizhu.mappingCaveat).toMatch(/manager: true/i)
    expect(byName.shuanwang.mappingCaveat).toMatch(/out of office/i)
    expect(byName.bxu.mappingCaveat).toMatch(/Entra\/Teams not verified/)
    expect(policy.candidates.every((row) => !Object.hasOwn(row, 'displayName'))).toBe(true)
    expect(bodyFree(policy)).toBe(true)
  })

  it('derives roster version and hash from policy content', () => {
    const policy = loaded()
    const hash = hashRosterPolicy(policy)
    const mutated = {
      ...policy,
      candidates: policy.candidates.map((row, index) => (
        index === 0 ? { ...row, eligible: !row.eligible } : row
      )),
    }

    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hashRosterPolicy(policy)).toBe(hash)
    expect(hashRosterPolicy(structuredClone(policy))).toBe(hash)
    expect(hashRosterPolicy(mutated)).not.toBe(hash)
    expect(approved().rosterPolicyVersion).toBe(hash)
    expect(approved().rosterPolicyHash).toBe(hash)
  })

  it('applies issue restrictions at the evidence timestamp', () => {
    const policy = loaded()
    const xuyin = {
      ...policy.candidates.find((row) => row.candidateName === 'xuyin'),
      issueRestrictions: { projects: ['BCFR'], excludeIssueKeys: ['BCFR-999'] },
    }
    const at = '2026-08-05T05:10:00.000Z'

    expect(isRosterEligibleAt(xuyin, at, issueContext({ project: 'BCFR', issueKey: 'BCFR-201' }))).toBe(true)
    expect(isRosterEligibleAt(xuyin, at, issueContext({ project: 'BCDA', issueKey: 'BCDA-10700' }))).toBe(false)
    expect(isRosterEligibleAt(xuyin, at, issueContext({ project: 'BCFR', issueKey: 'BCFR-999' }))).toBe(false)
    expect(rosterEligibilityAt(xuyin, at, issueContext({ project: 'BCDA', issueKey: 'BCDA-10700' })))
      .toBe('ineligible')
    expect(rosterEligibilityAt(xuyin, at, issueContext({ project: undefined, issueKey: 'BCFR-201' })))
      .toBe('unevaluable')
    expect(rosterEligibilityAt(xuyin, at, issueContext({ project: 'BCFR', issueKey: undefined })))
      .toBe('unevaluable')
  })

  it('uses a half-open [effectiveFrom, effectiveTo) interval', () => {
    const policy = loaded()
    const xuyin = {
      ...policy.candidates.find((row) => row.candidateName === 'xuyin'),
      effectiveFrom: '2026-08-05T05:00:00.000Z',
      effectiveUntil: '2026-08-05T06:00:00.000Z',
    }
    const context = issueContext()

    expect(isRosterEligibleAt(xuyin, '2026-08-05T05:00:00.000Z', context)).toBe(true)
    expect(isRosterEligibleAt(xuyin, '2026-08-05T05:59:59.000Z', context)).toBe(true)
    expect(isRosterEligibleAt(xuyin, '2026-08-05T06:00:00.000Z', context)).toBe(false)
    expect(isRosterEligibleAt(xuyin, '2026-08-05T04:59:59.000Z', context)).toBe(false)
  })

  it('fails closed for a missing roster approval', () => {
    expect(() => approveEligibleRoster({ policy: loaded(), approval: null }))
      .toThrow(/missing or stale/i)
    expect(() => approveEligibleRoster({ policy: loaded() }))
      .toThrow(/missing or stale/i)
  })

  it('fails closed for a stale approval hash and writes approvals only to temp artifacts', async () => {
    const policy = loaded()
    const stale = {
      ...validApproval({ policy, hashRosterPolicy }),
      rosterPolicyHash: '0'.repeat(64),
      rosterPolicyVersion: '0'.repeat(64),
    }
    const { directory, path } = await writeApproval(stale)
    temps.push(directory)
    const fromDisk = JSON.parse(await readFile(path, 'utf8'))

    expect(path).toContain(directory)
    expect(() => approveEligibleRoster({ policy, approval: fromDisk }))
      .toThrow(/missing or stale/i)
    expect(() => approveEligibleRoster({
      policy,
      approval: { ...validApproval({ policy, hashRosterPolicy }), decision: 'deferred' },
    })).toThrow(/missing or stale/i)
  })
})
