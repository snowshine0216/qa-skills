import { describe, expect, it } from 'vitest'
import universe from '../../../config/qe-candidate-universe.json' with { type: 'json' }
import { loadCandidateUniverse } from '../../lib/owner/candidateUniverse.mjs'
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import {
  CANDIDATE_ACCOUNT_IDS,
  CANDIDATE_ORDER,
  EXACT_PROJECTS,
} from './fixtures.mjs'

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
})
