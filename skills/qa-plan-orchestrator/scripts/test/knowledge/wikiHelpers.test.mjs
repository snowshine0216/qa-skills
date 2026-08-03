// Unit tests for wiki helper functions exported from ../lib/wikiHelpers.mjs
import { describe, it, expect } from 'vitest'
import { buildWikiQuerySources, buildWikiQueryTexts, formatWikiKnowledgeArtifact } from '../../lib/knowledge/wikiHelpers.mjs'

describe('buildWikiQueryTexts — baseline', () => {
  it('returns featureId when no other inputs are present', () => {
    const result = buildWikiQueryTexts({}, 'BCDA-9155')
    expect(result).toEqual(['BCDA-9155'])
  })

  it('appends deep_research_topics when present', () => {
    const task = { deep_research_topics: ['personal view', 'library subscription'] }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual(['BCDA-9155', 'personal view', 'library subscription'])
  })

  it('includes featureId', () => {
    const result = buildWikiQueryTexts({}, 'FEAT-1')
    expect(result).toContain('FEAT-1')
  })

  it('includes deep_research_topics', () => {
    const result = buildWikiQueryTexts({ deep_research_topics: ['auth', 'rbac'] }, 'FEAT-1')
    expect(result).toContain('auth')
    expect(result).toContain('rbac')
  })

  it('filters out null/undefined/empty values', () => {
    const result = buildWikiQueryTexts({ deep_research_topics: ['', null] }, 'FEAT-1')
    expect(result).toEqual(['FEAT-1'])
  })

  it('handles missing deep_research_topics gracefully', () => {
    const result = buildWikiQueryTexts({}, 'KEY-99')
    expect(result).toEqual(['KEY-99'])
  })
})

describe('buildWikiQueryTexts — enriched', () => {
  it('includes feature_summary when populated', () => {
    const task = { feature_summary: 'Open Personal View dashboard subscriptions in Library' }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual([
      'BCDA-9155',
      'Open Personal View dashboard subscriptions in Library',
    ])
  })

  it('includes confluence_page_title when populated', () => {
    const task = { confluence_page_title: 'Personal View Subscription — Final Solution' }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual([
      'BCDA-9155',
      'Personal View Subscription — Final Solution',
    ])
  })

  it('combines featureId, summary, page title, and deep_research_topics in stable order', () => {
    const task = {
      feature_summary: 'Open Personal View',
      confluence_page_title: 'PV Final Solution',
      deep_research_topics: ['locale cache'],
    }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual([
      'BCDA-9155',
      'Open Personal View',
      'PV Final Solution',
      'locale cache',
    ])
  })

  it('drops null and empty-string entries', () => {
    const task = {
      feature_summary: null,
      confluence_page_title: '',
      deep_research_topics: ['', null, 'real topic'],
    }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual(['BCDA-9155', 'real topic'])
  })
})

describe('buildWikiQuerySources — explainable provenance', () => {
  it('keeps feature key, Jira summary, Confluence title, and operator topics distinct', () => {
    expect(buildWikiQuerySources({
      feature_summary: 'Snapshot email toggle',
      confluence_page_title: 'Snapshot subscription design',
      deep_research_topics: ['privilege gate', 'mobile version'],
    }, 'BCIN-8194')).toEqual([
      { source: 'feature_key', text: 'BCIN-8194' },
      { source: 'jira_summary', text: 'Snapshot email toggle' },
      { source: 'confluence_title', text: 'Snapshot subscription design' },
      { source: 'operator_topic', text: 'privilege gate' },
      { source: 'operator_topic', text: 'mobile version' },
    ])
  })

  it('carries the captured operator request into relevance scoring', () => {
    expect(buildWikiQuerySources({
      raw_user_request_text: 'Email suppressed but snapshot still delivered; hide the toggle without privilege.',
    }, 'BCIN-8194')).toEqual([
      { source: 'feature_key', text: 'BCIN-8194' },
      { source: 'operator_topic', text: 'Email suppressed but snapshot still delivered; hide the toggle without privilege.' },
    ])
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
