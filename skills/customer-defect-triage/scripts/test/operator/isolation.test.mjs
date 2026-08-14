import { describe, expect, it } from 'vitest'
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { deriveProcessedBy } from '../../lib/owner/processedBy.mjs'
import { approveEligibleRoster, hashRosterPolicy, loadEligibleRoster, rosterEligibilityAt } from '../../lib/owner/rosterPolicy.mjs'
import { commentEvidence, issueContext, validApproval } from '../owner/rosterFixtures.mjs'
import { validateOperatorDirectory } from '../../lib/operator/directory.mjs'
import { buildRoutineChannelPayload, countRoutineChannelNames } from '../../lib/operator/routine.mjs'
import { expectedOperators, XUYIN_ACCOUNT_ID } from './fixtures.mjs'

const rosterPolicy = () => approveEligibleRoster({
  policy: loadEligibleRoster(roster),
  approval: validApproval({ policy: loadEligibleRoster(roster), hashRosterPolicy }),
})

describe('operator isolation from identity policy', () => {
  it('leaves Stage 4 eligibility and processedBy identical with or without directory membership', () => {
    const policy = rosterPolicy()
    const loaded = validateOperatorDirectory(directory)
    const xuyin = policy.candidates.find((row) => row.accountId === XUYIN_ACCOUNT_ID)
    const at = '2026-08-05T05:10:00.000Z'
    const issue = issueContext()
    const evidence = [commentEvidence({
      commentId: 'one-xuyin',
      accountId: XUYIN_ACCOUNT_ID,
      created: at,
    })]
    const input = { evidence, rosterPolicy: policy, issueContext: issue, asOf: '2026-08-06T00:00:00.000Z' }

    const eligibility = rosterEligibilityAt(xuyin, at, issue)
    const processed = deriveProcessedBy(input)
    const withoutMembership = {
      operators: loaded.operators.filter((row) => row.accountId !== XUYIN_ACCOUNT_ID),
    }
    expect(rosterEligibilityAt(xuyin, at, issue)).toBe(eligibility)
    expect(canonicalJson(deriveProcessedBy(input))).toBe(canonicalJson(processed))
    expect(loaded.operators.some((row) => row.accountId === XUYIN_ACCOUNT_ID)).toBe(true)
    expect(withoutMembership.operators.some((row) => row.accountId === XUYIN_ACCOUNT_ID)).toBe(false)
    expect(deriveProcessedBy(input).processedBy.map((row) => row.accountId)).toEqual([XUYIN_ACCOUNT_ID])

    const outsider = commentEvidence({
      commentId: 'operator-only',
      accountId: 'operator-only-not-roster',
      created: at,
    })
    expect(deriveProcessedBy({ ...input, evidence: [outsider] }).processedBy).toEqual([])
    expect(rosterEligibilityAt(
      policy.candidates.find((row) => row.accountId === 'operator-only-not-roster'),
      at,
      issue,
    )).toBe('ineligible')
  })

  it('omits operator display names from routine Teams and Feishu payloads', () => {
    const loaded = validateOperatorDirectory(directory)
    const previous = { rows: [] }
    const next = {
      rows: [{
        issueKey: 'BCDA-3401',
        inTriage: true,
        category: 'Unscheduled · Needs human review',
        priority: 'Major',
        status: 'Open',
        assignee: null,
        lastMeaningfulProgressAt: '2026-08-12T01:00:00.000Z',
        processedBy: [],
      }],
    }
    const teams = buildRoutineChannelPayload({ channel: 'teams', previous, next })
    const feishu = buildRoutineChannelPayload({ channel: 'feishu', previous, next })

    expect(countRoutineChannelNames(teams, loaded)).toBe(0)
    expect(countRoutineChannelNames(feishu, loaded)).toBe(0)
    expect(expectedOperators.every((row) => !JSON.stringify(teams).includes(row.displayName))).toBe(true)
    expect(expectedOperators.every((row) => !JSON.stringify(feishu).includes(row.displayName))).toBe(true)
  })
})
