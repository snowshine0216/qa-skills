import { describe, expect, it } from 'vitest'
import universe from '../../../config/qe-candidate-universe.json' with { type: 'json' }
import sealedRoster from '../../../config/eligible-roster.json' with { type: 'json' }
import liveRoster from '../../../config/live-eligible-roster.json' with { type: 'json' }
import {
  CANDIDATE_ACCOUNT_IDS as UNIVERSE_IDS,
  CANDIDATE_ORDER as UNIVERSE_ORDER,
  loadCandidateUniverse,
} from '../../lib/owner/candidateUniverse.mjs'
import {
  approveLiveEligibleRoster,
  LIVE_ACCOUNT_IDS,
  LIVE_CANDIDATE_ORDER,
  loadLiveEligibleRoster,
  toPresentationRoster,
} from '../../lib/owner/liveRoster.mjs'
import {
  approveEligibleRoster,
  findEligibleCandidate,
  hashRosterPolicy,
  loadEligibleRoster,
  mappingEvidenceSha256,
} from '../../lib/owner/rosterPolicy.mjs'
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import {
  CANDIDATE_ACCOUNT_IDS,
  CANDIDATE_ORDER,
  EXACT_PROJECTS,
} from './fixtures.mjs'
import { validApproval } from './rosterFixtures.mjs'

const LIZHU_ACCOUNT_ID = '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b'
const BCSA_LIZHU_AT = '2026-08-06T12:00:00.000Z'
const BCSA_4944 = { project: 'BCSA', issueKey: 'BCSA-4944' }

const loaded = () => loadCandidateUniverse(universe)

describe('qe candidate universe', () => {
  it('has exact membership and order for the twelve researched names', () => {
    const document = loaded()
    expect(document.candidates.map(({ candidateName }) => candidateName)).toEqual([...CANDIDATE_ORDER])
    expect(document.candidates.map(({ accountId }) => accountId)).toEqual(
      CANDIDATE_ORDER.map((name) => CANDIDATE_ACCOUNT_IDS[name]),
    )
  })

  it('records mapping caveats without display names or roster eligibility', () => {
    const byName = Object.fromEntries(loaded().candidates.map((row) => [row.candidateName, row]))
    expect(byName.lizhu.mappingCaveat).toMatch(/manager: true/i)
    expect(byName.lizhu.mappingCaveat).toMatch(/manager fallback is prohibited/i)
    expect(byName.shuanwang.mappingCaveat).toMatch(/out of office/i)
    expect(byName.shuanwang.mappingCaveat).toMatch(/present eligibility not proven/i)
    expect(byName.bxu.mappingCaveat).toMatch(/Entra\/Teams not verified/)
    expect(byName.yatong.mappingCaveat).toMatch(/Entra\/Teams not verified/)
    expect(byName.yihu.mappingCaveat).toMatch(/Entra\/Teams not verified/)
    expect(byName.miyan.mappingCaveat).toMatch(/Entra\/Teams not verified/)
    expect(byName.bizhu.mappingCaveat).toMatch(/Entra\/Teams not verified/)
    expect(loaded().candidates.every((row) => !Object.hasOwn(row, 'displayName'))).toBe(true)
    expect(loaded().candidates.every((row) => !Object.hasOwn(row, 'eligible'))).toBe(true)
  })

  it('binds the exact five-project source and stays recursively body-free', () => {
    expect(loaded().projects).toEqual([...EXACT_PROJECTS])
    expect(bodyFree(loaded())).toBe(true)
    expect(JSON.stringify(loaded())).not.toMatch(/BCEN|BHDE|displayName|eligible-roster/i)
  })

  it('rejects reordered, incomplete, or extra candidate documents', () => {
    const [first, second, ...rest] = universe.candidates
    expect(() => loadCandidateUniverse({
      ...universe,
      candidates: [second, first, ...rest],
    })).toThrow('Candidate universe order must be exactly')
    expect(() => loadCandidateUniverse({
      ...universe,
      candidates: universe.candidates.slice(1),
    })).toThrow('Candidate universe order must be exactly')
    expect(() => loadCandidateUniverse({
      ...universe,
      projects: [...EXACT_PROJECTS, 'BCEN'],
    })).toThrow('Source scope must be exactly')
  })

  it('keeps CANDIDATE_ORDER at exactly twelve names without nwang', () => {
    expect(UNIVERSE_ORDER).toEqual([...CANDIDATE_ORDER])
    expect(UNIVERSE_ORDER).toHaveLength(12)
    expect(UNIVERSE_ORDER).not.toContain('nwang')
    expect(Object.hasOwn(UNIVERSE_IDS, 'nwang')).toBe(false)
  })
})

const liveLoaded = () => loadLiveEligibleRoster(liveRoster)

describe('live eligible roster', () => {
  it('is the sealed twelve plus nwang last with the live account id', () => {
    const policy = liveLoaded()
    expect(LIVE_CANDIDATE_ORDER).toEqual([...UNIVERSE_ORDER, 'nwang'])
    expect(policy.candidates.map(({ candidateName }) => candidateName)).toEqual([...LIVE_CANDIDATE_ORDER])
    expect(policy.candidates.map(({ accountId }) => accountId)).toEqual(
      LIVE_CANDIDATE_ORDER.map((name) => LIVE_ACCOUNT_IDS[name]),
    )
    expect(policy.candidates.at(-1)).toMatchObject({
      candidateName: 'nwang',
      accountId: '5c044c2fd8fae3561c1966c0',
      eligible: true,
    })
    expect(LIVE_ACCOUNT_IDS.nwang).toBe('5c044c2fd8fae3561c1966c0')
    expect(UNIVERSE_ORDER).toHaveLength(12)
    expect(UNIVERSE_ORDER).not.toContain('nwang')
  })

  it('records a live-only mapping caveat and hash without a displayName', () => {
    const nwang = liveLoaded().candidates.at(-1)
    expect(nwang.mappingCaveat).toMatch(/live roster only/i)
    expect(nwang.mappingCaveat).toMatch(/absent from sealed Stage 4 universe/i)
    expect(nwang.mappingEvidenceSha256).toBe(mappingEvidenceSha256(nwang))
    expect(liveLoaded().candidates.every((row) => !Object.hasOwn(row, 'displayName'))).toBe(true)
    expect(bodyFree(liveLoaded())).toBe(true)
  })

  it('presents candidateName as displayName including nwang', () => {
    const roster = toPresentationRoster(liveLoaded())
    expect(roster).toEqual(LIVE_CANDIDATE_ORDER.map((name) => ({
      accountId: LIVE_ACCOUNT_IDS[name],
      displayName: name,
    })))
  })

  it('rejects a sealed-only twelve-name document and a wrong nwang account', () => {
    expect(() => loadLiveEligibleRoster(sealedRoster)).toThrow(/nwang|13|live/i)
    expect(() => loadLiveEligibleRoster({
      ...liveRoster,
      candidates: liveRoster.candidates.slice(0, 12),
    })).toThrow(/nwang|13|live/i)
    expect(() => loadLiveEligibleRoster({
      ...liveRoster,
      candidates: liveRoster.candidates.map((row) => (
        row.candidateName === 'nwang' ? { ...row, accountId: 'wrong-nwang' } : row
      )),
    })).toThrow(/nwang|13|live/i)
  })

  it('makes every live candidate BCSA-eligible without adding BCSA to document projects', () => {
    const policy = liveLoaded()
    expect(policy.projects).toEqual([...EXACT_PROJECTS])
    expect(liveRoster.projects).toEqual([...EXACT_PROJECTS])
    expect(policy.projects).not.toContain('BCSA')
    expect(policy.candidates).toHaveLength(13)
    expect(policy.candidates.every((row) => row.issueRestrictions.projects.includes('BCSA'))).toBe(true)

    const sealed = loadEligibleRoster(sealedRoster)
    expect(sealed.candidates.every((row) => !row.issueRestrictions.projects.includes('BCSA'))).toBe(true)
  })

  it('finds lizhu on BCSA against the approved live roster and not the sealed twelve', () => {
    const live = findEligibleCandidate(
      approveLiveEligibleRoster(liveRoster),
      LIZHU_ACCOUNT_ID,
      BCSA_LIZHU_AT,
      BCSA_4944,
    )
    expect(live).not.toBeNull()
    expect(live.candidateName).toBe('lizhu')

    const sealedPolicy = loadEligibleRoster(sealedRoster)
    expect(findEligibleCandidate(
      approveEligibleRoster({
        policy: sealedPolicy,
        approval: validApproval({ policy: sealedPolicy, hashRosterPolicy }),
      }),
      LIZHU_ACCOUNT_ID,
      BCSA_LIZHU_AT,
      BCSA_4944,
    )).toBeNull()
  })
})
