import { describe, expect, it } from 'vitest'
import { buildPinnedResearchSelectors } from '../../lib/frozenEvidence/capture/qpoResearchSelector.mjs'
import { captureRelayContract } from '../../lib/frozenEvidence/campaignCapture.mjs'

const commit = 'a'.repeat(40)
const decision = JSON.stringify({ schema_version: 1, feature_key: 'BCED-5432', entry: { feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required' } })

describe('pinned QPO research selectors', () => {
  it('derives all six family authorities from raw decision/task inputs and parent-attests their non-self-referential outputs', () => {
    const selectors = buildPinnedResearchSelectors({
      featureId: 'BCED-5432', qpoCommit: commit, rawDecision: decision,
      task: {
        knowledge_pack_key: null, deep_research_topics: [], supplemental_confluence_jira_keys: ['BCED-5100', 'BCED-5101'],
        supplemental_confluence_page_ids: ['12345', '67890'],
        capability_query: 'Workstation Change Journal comments', capability_source_ids: ['6456639687'],
        wiki_query_sources: [{ source: 'feature_key', text: 'BCED-5432' }], wiki_selected_source_ids: ['report-editor-selectors'],
        xf_selected_source_ids: ['xf_post_save_dirty_flag_clearing_atomic_with_persistence'],
      },
    })

    expect(selectors.capability).toMatchObject({ provider: 'confluence', query_inventory: [{ query: 'Workstation Change Journal comments', result_policy: 'nonzero' }], source_selection: [{ source_id: '6456639687', required: true }], selector_provenance: { owner: 'qpo', qpo_commit: commit, output: { legacy_reference: 'Workstation' } } })
    expect(selectors.knowledge_pack).toMatchObject({ not_applicable: true })
    expect(selectors.deep_research).toMatchObject({ not_applicable: true })
    expect(selectors.supplemental_research).toMatchObject({ provider: 'confluence', query_inventory: [{ query: 'BCED-5100', result_policy: 'zero_allowed' }, { query: 'BCED-5101', result_policy: 'zero_allowed' }] })
    expect(selectors.supplemental_research.source_selection).toEqual([{ source_id: '12345', required: true }, { source_id: '67890', required: true }])
    expect(selectors.wiki_knowledge.not_applicable).toBeUndefined()
    expect(selectors.wiki_knowledge).toMatchObject({ query_inventory: [{ query: 'BCED-5432', result_policy: 'zero_allowed' }], source_selection: [{ source_id: 'report-editor-selectors', required: true }] })
    expect(selectors.xf_knowledge.not_applicable).toBeUndefined()
    expect(selectors.xf_knowledge.source_selection).toEqual([{ source_id: 'xf_post_save_dirty_flag_clearing_atomic_with_persistence', required: true }])
    expect(selectors.trusted_selector.capability).toMatchObject({ parent_attested: true, qpo_commit: commit })
    expect(JSON.stringify(selectors.capability.selector_provenance.output)).not.toContain('selector_provenance')
  })

  it('permits capability N/A only for the authoritative not-applicable decision and retains BCVE Google Maps special authority', () => {
    const selectors = buildPinnedResearchSelectors({
      featureId: 'BCVE-6124', qpoCommit: commit,
      rawDecision: JSON.stringify({ schema_version: 1, feature_key: 'BCVE-6124', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' } }),
      task: {}, googleMaps: { provider: 'tavily', query: 'Google Maps JavaScript API documentation', source_url_prefix: 'https://developers.google.com/maps/' },
    })
    expect(selectors.capability).toMatchObject({ not_applicable: true })
    expect(selectors.deep_research).toMatchObject({ provider: 'tavily', query: 'Google Maps JavaScript API documentation', source_url_prefix: 'https://developers.google.com/maps/' })
  })

  it('rejects an unpinned, mismatched, or malformed raw decision instead of inferring selectors', () => {
    expect(() => buildPinnedResearchSelectors({ featureId: 'BCVE-6124', qpoCommit: 'bad', rawDecision: decision })).toThrow(/commit/i)
    expect(() => buildPinnedResearchSelectors({ featureId: 'BCVE-6124', qpoCommit: commit, rawDecision: decision })).toThrow(/feature/i)
  })

  it('wires the pinned selector and parent attestation into every capture source contract', () => {
    const config = {
      id: 'fixture', qpoCommit: commit, cases: ['BCVE-6124'], lanes: ['cutoff_clean'], laneContracts: { cutoff_clean: {} }, designSources: {},
      captureContracts: { 'BCVE-6124': { as_of: '2026-08-10T00:00:00.000Z', research_selector_input: {
        raw_decision: JSON.stringify({ schema_version: 1, feature_key: 'BCVE-6124', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' } }), task: {},
      } } },
    }
    const contract = captureRelayContract({ outputRoot: '/tmp/frozen', config, caseId: 'BCVE-6124', lane: 'cutoff_clean', family: 'wiki_knowledge' })
    expect(contract.source_contract.research.wiki_knowledge.selector_provenance.qpo_commit).toBe(commit)
    expect(contract.source_contract.research.trusted_selector.wiki_knowledge.parent_attested).toBe(true)
    expect(contract.source_contract.research.capability).toMatchObject({ not_applicable: true })
  })
})
