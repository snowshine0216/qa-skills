// Mirrored leaf test for scripts/lib/postValidate/featureClassificationContext.mjs
// — pure task-state derivations shared by postValidatePhase4a/4b/5a/6.
import { describe, it, expect } from 'vitest'
import {
  buildDesignValidationContext,
  resolveFeatureClassification,
  buildCanonicalCompletenessContext,
} from '../../lib/postValidate/featureClassificationContext.mjs'

describe('resolveFeatureClassification', () => {
  it('returns "non_user_facing" when task.feature_classification is exactly that (case/space tolerant)', () => {
    expect(resolveFeatureClassification({ feature_classification: 'non_user_facing' })).toBe('non_user_facing')
    expect(resolveFeatureClassification({ feature_classification: '  Non_User_Facing  ' })).toBe('non_user_facing')
  })

  it('defaults to "user_facing" for any other value, including unset', () => {
    expect(resolveFeatureClassification({})).toBe('user_facing')
    expect(resolveFeatureClassification({ feature_classification: 'internal' })).toBe('user_facing')
  })
})

describe('buildCanonicalCompletenessContext', () => {
  it('skips EndToEnd/i18n/Accessibility only for non_user_facing features', () => {
    expect(buildCanonicalCompletenessContext({ feature_classification: 'non_user_facing' }).skipLayers)
      .toEqual(['EndToEnd', 'i18n', 'Accessibility'])
  })

  it('skips nothing for user_facing (or unclassified) features', () => {
    expect(buildCanonicalCompletenessContext({}).skipLayers).toEqual([])
  })
})

describe('buildDesignValidationContext', () => {
  it('requires no traces when the task has neither supporting issues nor deep-research topics', () => {
    const ctx = buildDesignValidationContext({ supporting_issue_keys: [], deep_research_topics: [] })
    expect(ctx).toEqual({
      requireSupportTrace: false,
      requireResearchTrace: false,
      requireTraceability: false,
      requiredTopics: [],
    })
  })

  it('requireTraceability is true when supporting issues are present, even with no research topics', () => {
    const ctx = buildDesignValidationContext({ supporting_issue_keys: ['BCIN-1'], deep_research_topics: [] })
    expect(ctx.requireSupportTrace).toBe(true)
    expect(ctx.requireResearchTrace).toBe(false)
    expect(ctx.requireTraceability).toBe(true)
  })

  it('requireTraceability is true when deep-research topics are present, even with no supporting issues', () => {
    const ctx = buildDesignValidationContext({ supporting_issue_keys: [], deep_research_topics: ['topic-a'] })
    expect(ctx.requireResearchTrace).toBe(true)
    expect(ctx.requireSupportTrace).toBe(false)
    expect(ctx.requireTraceability).toBe(true)
    expect(ctx.requiredTopics).toEqual(['topic-a'])
  })
})
