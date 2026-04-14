// Unit tests for wiki helper functions exported from ../lib/wikiHelpers.mjs
import { describe, it, expect } from 'vitest'
import { buildWikiQueryTexts, formatWikiKnowledgeArtifact } from '../lib/wikiHelpers.mjs'

describe('buildWikiQueryTexts', () => {
  it('includes featureId', () => {
    const result = buildWikiQueryTexts({}, 'FEAT-1')
    expect(result).toContain('FEAT-1')
  })

  it('includes feature_family when present', () => {
    const result = buildWikiQueryTexts({ feature_family: 'payments' }, 'FEAT-1')
    expect(result).toContain('payments')
  })

  it('includes deep_research_topics', () => {
    const result = buildWikiQueryTexts({ deep_research_topics: ['auth', 'rbac'] }, 'FEAT-1')
    expect(result).toContain('auth')
    expect(result).toContain('rbac')
  })

  it('filters out null/undefined/empty values', () => {
    const result = buildWikiQueryTexts({ feature_family: null, deep_research_topics: ['', null] }, 'FEAT-1')
    expect(result).toEqual(['FEAT-1'])
  })

  it('handles missing deep_research_topics gracefully', () => {
    const result = buildWikiQueryTexts({ feature_family: 'qa' }, 'KEY-99')
    expect(result).toEqual(['KEY-99', 'qa'])
  })
})

describe('formatWikiKnowledgeArtifact', () => {
  it('includes UNTRUSTED disclaimer', () => {
    const result = formatWikiKnowledgeArtifact('FEAT-1', { articles: [], status: 'ok' })
    expect(result).toContain('UNTRUSTED')
  })

  it('includes featureId in heading', () => {
    const result = formatWikiKnowledgeArtifact('FEAT-1', { articles: [], status: 'ok' })
    expect(result).toContain('FEAT-1')
  })

  it('includes status and article count', () => {
    const result = formatWikiKnowledgeArtifact('FEAT-1', { articles: [], status: 'degraded' })
    expect(result).toContain('degraded')
    expect(result).toContain('Articles loaded**: 0')
  })

  it('renders article title, type, tags and body', () => {
    const knowledge = {
      status: 'ok',
      articles: [{
        slug: 'auth-flow',
        title: 'Auth Flow',
        type: 'operational',
        tags: ['auth', 'login'],
        body: 'Step 1: go to login page.',
      }],
    }
    const result = formatWikiKnowledgeArtifact('FEAT-1', knowledge)
    expect(result).toContain('Auth Flow')
    expect(result).toContain('auth-flow')
    expect(result).toContain('operational')
    expect(result).toContain('auth, login')
    expect(result).toContain('Step 1: go to login page.')
  })

  it('handles articles with no body', () => {
    const knowledge = {
      status: 'ok',
      articles: [{ slug: 'empty', title: 'Empty', type: 'operational', tags: [], body: null }],
    }
    const result = formatWikiKnowledgeArtifact('FEAT-1', knowledge)
    expect(result).toContain('Empty')
    // Should not throw or include "null"
    expect(result).not.toContain('null')
  })
})
