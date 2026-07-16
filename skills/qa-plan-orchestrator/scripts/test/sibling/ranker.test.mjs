import { describe, it, expect } from 'vitest'
import { RANKER_CONFIG, rankerConfigHash } from '../../lib/sibling/rankerConfig.mjs'
import { buildSiblingQueries, rankSiblingCandidates, rerankHydratedCandidates } from '../../lib/sibling/ranker.mjs'

// Candidate input shape (spec §5/§7; defined here for Wave D/E to consume):
// { page_id, page_key, title, excerpt, recency, page_body?, xmind_texts?: string[] }

const PROFILE = {
  current_key: 'BCIN-9001',
  phrases: ['object browser'],
  distinctive_tokens: ['browser', 'information'],
  surface_tokens: ['library-report'],
  generic_tokens: ['ability', 'report', 'library', 'display'],
  child_phrases: [],
}

const CATALOG_STATS = {
  N: 10,
  oldestYYMM: 2401,
  idf: new Map([
    ['browser', 2.0],
    ['information', 2.0],
  ]),
}

describe('RANKER_CONFIG', () => {
  it('pins ranker_version and every literal weight/threshold from spec §5', () => {
    expect(RANKER_CONFIG.ranker_version).toBe('sibling-ranker-v1')
    expect(RANKER_CONFIG.weights.stage1).toEqual({
      title_phrase: 10,
      excerpt_phrase: 6,
      distinctive_idf_title: 4,
      distinctive_idf_excerpt: 2,
      title_surface: 3,
      excerpt_surface: 1,
      recency_max_bonus: 2,
      recency_divisor_months: 12,
    })
    expect(RANKER_CONFIG.weights.stage2).toEqual({
      page_body_phrase: 4,
      xmind_phrase: 6,
      distinctive_idf_body: 1,
      distinctive_idf_xmind: 1.5,
    })
    expect(RANKER_CONFIG.thresholds).toEqual({
      stage1_min: 12,
      stage2_min: 16,
      hydrate_cap: 12,
      select_cap: 5,
    })
  })

  it('rankerConfigHash is a stable 64-char lowercase hex digest', () => {
    const digest = rankerConfigHash(RANKER_CONFIG)
    expect(digest).toMatch(/^[0-9a-f]{64}$/)
    expect(rankerConfigHash(RANKER_CONFIG)).toBe(digest)
  })

  it('rankerConfigHash changes when a weight changes', () => {
    const mutated = { ...RANKER_CONFIG, weights: { ...RANKER_CONFIG.weights, stage1: { ...RANKER_CONFIG.weights.stage1, title_phrase: 11 } } }
    expect(rankerConfigHash(mutated)).not.toBe(rankerConfigHash(RANKER_CONFIG))
  })
})

describe('buildSiblingQueries', () => {
  it('emits at most 3 escaped CQL strings with the ancestor clause, for the first 3 profile phrases', () => {
    const profile = { ...PROFILE, phrases: ['object browser', 'objects information', 'library workflow', 'a fourth phrase'] }
    const queries = buildSiblingQueries(profile, RANKER_CONFIG, { indexPageId: '4895441192' })
    expect(queries).toHaveLength(3)
    expect(queries[0]).toBe('type = page AND ancestor = 4895441192 AND siteSearch ~ "object browser"')
    expect(queries[1]).toBe('type = page AND ancestor = 4895441192 AND siteSearch ~ "objects information"')
    expect(queries[2]).toBe('type = page AND ancestor = 4895441192 AND siteSearch ~ "library workflow"')
  })

  it('escapes backslashes and double quotes in a phrase', () => {
    const profile = { ...PROFILE, phrases: ['foo "bar" baz\\qux'] }
    const [query] = buildSiblingQueries(profile, RANKER_CONFIG, { indexPageId: '123' })
    expect(query).toBe('type = page AND ancestor = 123 AND siteSearch ~ "foo \\"bar\\" baz\\\\qux"')
  })

  it('returns [] for a profile with no phrases (insufficient/empty profile)', () => {
    const profile = { ...PROFILE, phrases: [] }
    expect(buildSiblingQueries(profile, RANKER_CONFIG, { indexPageId: '123' })).toEqual([])
    expect(buildSiblingQueries({}, RANKER_CONFIG, { indexPageId: '123' })).toEqual([])
  })
})

describe('rankSiblingCandidates (stage 1)', () => {
  it('a phrase-matching page outscores and is eligible while a generic-only page is rejected', () => {
    const phraseMatchPage = {
      page_id: '101',
      title: 'Library Report Object Browser Enhancements',
      excerpt: 'Adds object browser support for information display',
      recency: 2405,
    }
    const genericOnlyPage = {
      page_id: '102',
      title: 'Report Library Enhancements',
      excerpt: 'General improvements to the report library experience',
      recency: 2402,
    }

    const { eligible, rejected } = rankSiblingCandidates({
      profile: PROFILE,
      candidates: [genericOnlyPage, phraseMatchPage],
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })

    expect(eligible).toHaveLength(1)
    expect(eligible[0].page_id).toBe('101')
    expect(eligible[0].stage1_score).toBeGreaterThanOrEqual(12)
    expect(eligible[0].phrase_match_count).toBeGreaterThanOrEqual(1)

    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toMatchObject({ page_id: '102', stage: 'stage1', reason_code: 'generic-only' })
    expect(rejected[0].score).toBeLessThan(12)
  })

  it('rejects a candidate whose stage1 score is below the 12 minimum', () => {
    const weakPage = {
      page_id: '103',
      title: 'Unrelated Dashboard Notes',
      excerpt: 'Nothing distinctive here at all',
      recency: 2401,
    }
    const { eligible, rejected } = rankSiblingCandidates({
      profile: PROFILE,
      candidates: [weakPage],
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })
    expect(eligible).toHaveLength(0)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].reason_code).toBe('below-threshold')
    expect(rejected[0].score).toBeLessThan(12)
  })

  it('sorts ties by recency descending, then page id ascending', () => {
    const template = {
      title: 'Library Report Object Browser Enhancements',
      excerpt: 'Adds object browser support for information display',
    }
    // Both 2500 and 2600 exceed oldest+24 months, so the recency bonus is
    // capped at 2 for both — their total stage1 scores are identical, so
    // sort must fall through to recency, then page id.
    const candidateX = { ...template, page_id: '400', recency: 2500 }
    const candidateY = { ...template, page_id: '300', recency: 2600 }
    const candidateZ = { ...template, page_id: '150', recency: 2600 }

    const { eligible } = rankSiblingCandidates({
      profile: PROFILE,
      candidates: [candidateX, candidateY, candidateZ],
      catalogStats: { ...CATALOG_STATS, oldestYYMM: 2300 },
      config: RANKER_CONFIG,
    })

    expect(eligible.map((row) => row.page_id)).toEqual(['150', '300', '400'])
  })

  it('caps the eligible shortlist at hydrate_cap (12)', () => {
    const candidates = Array.from({ length: 20 }, (_, i) => ({
      page_id: String(200 + i),
      title: 'Object Browser Notes ' + i,
      excerpt: 'object browser information details ' + i,
      recency: 2401 + i,
    }))
    const { eligible } = rankSiblingCandidates({
      profile: PROFILE,
      candidates,
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })
    expect(eligible.length).toBeLessThanOrEqual(RANKER_CONFIG.thresholds.hydrate_cap)
  })
})

describe('rerankHydratedCandidates (stage 2)', () => {
  it('stage-2 XMind phrase overlap lifts a borderline page past stage2 >= 16', () => {
    const baseCandidate = {
      page_id: '501',
      title: 'Library Report Browser',
      excerpt: '',
      recency: null,
    }
    const withoutXmind = { ...baseCandidate }
    const withXmind = { ...baseCandidate, xmind_texts: ['This plan documents the object browser configuration workflow'] }

    const withoutResult = rerankHydratedCandidates({
      profile: PROFILE,
      candidates: [withoutXmind],
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })
    expect(withoutResult.selected).toHaveLength(0)
    expect(withoutResult.rejected[0].score).toBeLessThan(16)

    const withResult = rerankHydratedCandidates({
      profile: PROFILE,
      candidates: [withXmind],
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })
    expect(withResult.selected).toHaveLength(1)
    expect(withResult.selected[0].stage2_score).toBeGreaterThanOrEqual(16)
    expect(withResult.selected[0].stage2_score).toBeGreaterThan(withoutResult.rejected[0].score)
    expect(withResult.selected[0].score_reasons.some((r) => r.includes('XMind'))).toBe(true)
  })

  it('selects fewer than five pages when only two cross the stage2 threshold', () => {
    const strongTemplate = {
      title: 'Library Report Object Browser',
      excerpt: 'object browser information workflow',
      page_body: 'object browser information workflow details',
    }
    const weakTemplate = {
      title: 'Unrelated Notes',
      excerpt: 'nothing distinctive',
      page_body: 'still nothing distinctive here',
    }
    const candidates = [
      { ...strongTemplate, page_id: '601', recency: 2410 },
      { ...strongTemplate, page_id: '602', recency: 2411 },
      { ...weakTemplate, page_id: '603', recency: 2401 },
      { ...weakTemplate, page_id: '604', recency: 2401 },
      { ...weakTemplate, page_id: '605', recency: 2401 },
    ]

    const { selected } = rerankHydratedCandidates({
      profile: PROFILE,
      candidates,
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })

    expect(selected.length).toBe(2)
    expect(selected.map((row) => row.page_id).sort()).toEqual(['601', '602'])
  })

  it('caps final selection at select_cap (5) even when more pages cross the threshold', () => {
    const strongTemplate = {
      title: 'Library Report Object Browser',
      excerpt: 'object browser information workflow',
      page_body: 'object browser information workflow details',
    }
    const candidates = Array.from({ length: 8 }, (_, i) => ({
      ...strongTemplate,
      page_id: String(700 + i),
      recency: 2410 + i,
    }))

    const { selected } = rerankHydratedCandidates({
      profile: PROFILE,
      candidates,
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })
    expect(selected.length).toBe(RANKER_CONFIG.thresholds.select_cap)
  })

  it('selected rows carry the typed manifest contract fields', () => {
    const candidate = {
      page_id: '801',
      page_key: null,
      title: 'Library Report Object Browser',
      excerpt: 'object browser information',
      recency: 2410,
      folder_id: 'folder-24.10',
      folder_title: '24.10',
      page_body: 'object browser information details',
    }
    const { selected } = rerankHydratedCandidates({
      profile: PROFILE,
      candidates: [candidate],
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })
    expect(selected).toHaveLength(1)
    const row = selected[0]
    expect(row).toMatchObject({
      page_id: '801',
      title: 'Library Report Object Browser',
      folder_id: 'folder-24.10',
      folder_title: '24.10',
      recency: 2410,
    })
    expect(typeof row.stage1_score).toBe('number')
    expect(typeof row.stage2_score).toBe('number')
    expect(Array.isArray(row.score_reasons)).toBe(true)
    expect(typeof row.phrase_match_count).toBe('number')
  })

  it('rejected stage-2 rows carry stage, score, reason_code, reason', () => {
    const candidate = { page_id: '901', title: 'Unrelated Notes', excerpt: 'nothing distinctive', recency: 2401 }
    const { rejected } = rerankHydratedCandidates({
      profile: PROFILE,
      candidates: [candidate],
      catalogStats: CATALOG_STATS,
      config: RANKER_CONFIG,
    })
    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toMatchObject({ page_id: '901', title: 'Unrelated Notes', stage: 'stage2' })
    expect(typeof rejected[0].score).toBe('number')
    expect(typeof rejected[0].reason_code).toBe('string')
    expect(typeof rejected[0].reason).toBe('string')
  })
})
