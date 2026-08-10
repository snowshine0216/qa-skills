import { createHash } from 'node:crypto'

const COMMIT = /^[0-9a-f]{40}$/
const KEY = /^[A-Z][A-Z0-9]{1,9}-\d+$/
const families = Object.freeze(['wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: QPO research selector ${message}`) }
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const digest = value => createHash('sha256').update(`${JSON.stringify(canonical(value), null, 2)}\n`).digest('hex')
const key = value => String(value ?? '').trim().toUpperCase()
const unique = values => [...new Set(values)]

const decisionFor = ({ featureId, rawDecision }) => {
  let parsed
  try { parsed = JSON.parse(rawDecision) } catch { fail('raw pinned feature decision is not JSON') }
  if (parsed?.schema_version !== 1 || key(parsed?.feature_key) !== featureId || !parsed?.entry || typeof parsed.entry !== 'object') fail('raw pinned feature decision does not match feature')
  const entry = parsed.entry
  if (!['net-new', 'enhancement', 'parity-port'].includes(entry.feature_type) || !['required', 'not-applicable'].includes(entry.capability_applicability)) fail('raw pinned feature decision is incomplete')
  if (entry.capability_applicability === 'required' && typeof entry.legacy_reference !== 'string') fail('required capability decision lacks legacy reference')
  return Object.freeze({ raw_sha256: createHash('sha256').update(rawDecision).digest('hex'), entry: structuredClone(entry) })
}

const provenance = ({ family, featureId, qpoCommit, decision, selector }) => {
  const output = Object.freeze({ family, feature_id: featureId, decision_raw_sha256: decision.raw_sha256, ...selector })
  const output_sha256 = digest(output)
  return Object.freeze({ selector_provenance: Object.freeze({ owner: 'qpo', qpo_commit: qpoCommit, output, output_sha256 }), trusted: Object.freeze({ parent_attested: true, qpo_commit: qpoCommit, output_sha256 }) })
}
const authority = ({ family, featureId, qpoCommit, decision, provider, query_inventory = [], source_selection = [], selector }) => {
  const stamp = provenance({ family, featureId, qpoCommit, decision, selector })
  return Object.freeze({ provider, query_inventory, source_selection, selector_provenance: stamp.selector_provenance, trusted: stamp.trusted })
}
const notApplicable = ({ family, featureId, qpoCommit, decision, reason, selector = {} }) => {
  const stamp = provenance({ family, featureId, qpoCommit, decision, selector: { not_applicable: true, reason, ...selector } })
  return Object.freeze({ not_applicable: true, reason, selector_provenance: stamp.selector_provenance, trusted: stamp.trusted })
}
const keys = values => unique((Array.isArray(values) ? values : []).map(key).filter(value => {
  if (!KEY.test(value)) fail('Jira-key selector inventory is invalid')
  return true
})).sort()
const sourceIds = values => unique((Array.isArray(values) ? values : []).map(value => String(value ?? '').trim()).filter(Boolean)).sort()
const pageIds = values => sourceIds(values).filter(value => {
  if (!/^\d+$/.test(value)) fail('Confluence page selector inventory is invalid')
  return true
})
const wikiQueries = values => (Array.isArray(values) ? values : []).map(row => ({ source: String(row?.source ?? '').trim(), text: String(row?.text ?? '').trim() })).filter(row => {
  if (!row.source || !row.text) fail('wiki query source inventory is invalid')
  return true
})

export const buildPinnedResearchSelectors = ({ featureId: rawFeatureId, qpoCommit, rawDecision, task = {}, googleMaps = null }) => {
  const featureId = key(rawFeatureId)
  if (!KEY.test(featureId) || !COMMIT.test(qpoCommit ?? '') || typeof rawDecision !== 'string') fail('requires feature id, pinned commit, and raw pinned decision')
  const decision = decisionFor({ featureId, rawDecision })
  const topics = unique((Array.isArray(task.deep_research_topics) ? task.deep_research_topics : []).filter(value => typeof value === 'string' && value.trim()).map(value => value.trim())).sort()
  const supplementalKeys = keys(task.supplemental_confluence_jira_keys)
  const supplementalPages = pageIds(task.supplemental_confluence_page_ids)
  const wikiQuerySources = wikiQueries(task.wiki_query_sources)
  const wikiSources = sourceIds(task.wiki_selected_source_ids)
  const xfSources = sourceIds(task.xf_selected_source_ids)
  const capabilityQuery = String(task.capability_query ?? '').trim()
  const capabilitySources = pageIds(task.capability_source_ids)
  const pack = typeof task.knowledge_pack_key === 'string' ? task.knowledge_pack_key.trim() : ''
  if (decision.entry.capability_applicability === 'required' && (!capabilityQuery || capabilitySources.length === 0)) fail('required capability selector lacks a query or selected source')
  const all = {
    wiki_knowledge: authority({ family: 'wiki_knowledge', featureId, qpoCommit, decision, provider: 'qpo-wiki', query_inventory: wikiQuerySources.map(row => ({ query: row.text, result_policy: 'zero_allowed' })), source_selection: wikiSources.map(source_id => ({ source_id, required: true })), selector: { query_sources: wikiQuerySources, selected_source_ids: wikiSources } }),
    capability: decision.entry.capability_applicability === 'not-applicable'
      ? notApplicable({ family: 'capability', featureId, qpoCommit, decision, reason: 'Pinned QPO feature decision declares capability_applicability=not-applicable.' })
      : authority({ family: 'capability', featureId, qpoCommit, decision, provider: 'confluence', query_inventory: [{ query: capabilityQuery, result_policy: 'nonzero' }], source_selection: capabilitySources.map(source_id => ({ source_id, required: true })), selector: { legacy_reference: decision.entry.legacy_reference, selected_source_ids: capabilitySources } }),
    knowledge_pack: pack
      ? authority({ family: 'knowledge_pack', featureId, qpoCommit, decision, provider: 'qpo-knowledge-pack', selector: { knowledge_pack_key: pack } })
      : notApplicable({ family: 'knowledge_pack', featureId, qpoCommit, decision, reason: 'Pinned QPO task has no knowledge_pack_key.', selector: { knowledge_pack_key: null } }),
    deep_research: googleMaps
      ? (() => {
          const selected = authority({ family: 'deep_research', featureId, qpoCommit, decision, provider: googleMaps.provider, query_inventory: [{ query: googleMaps.query, result_policy: 'nonzero' }], source_selection: [{ url_prefix: googleMaps.source_url_prefix, required: true }], selector: { google_maps: structuredClone(googleMaps) } })
          return Object.freeze({ ...selected, query: googleMaps.query, source_url_prefix: googleMaps.source_url_prefix })
        })()
      : topics.length > 0
        ? authority({ family: 'deep_research', featureId, qpoCommit, decision, provider: 'tavily', query_inventory: topics.map(query => ({ query, result_policy: 'zero_allowed' })), selector: { topics } })
        : notApplicable({ family: 'deep_research', featureId, qpoCommit, decision, reason: 'Pinned QPO task has no deep_research_topics.', selector: { topics: [] } }),
    supplemental_research: supplementalKeys.length > 0
      ? authority({ family: 'supplemental_research', featureId, qpoCommit, decision, provider: 'confluence', query_inventory: supplementalKeys.map(query => ({ query, result_policy: 'zero_allowed' })), source_selection: supplementalPages.map(source_id => ({ source_id, required: true })), selector: { confluence_jira_key_inventory: supplementalKeys, selected_page_ids: supplementalPages } })
      : notApplicable({ family: 'supplemental_research', featureId, qpoCommit, decision, reason: 'Pinned QPO task has no supplemental Confluence Jira-key inventory.', selector: { confluence_jira_key_inventory: [] } }),
    xf_knowledge: authority({ family: 'xf_knowledge', featureId, qpoCommit, decision, provider: 'qpo-xf-reservoir', source_selection: xfSources.map(source_id => ({ source_id, required: true })), selector: { retrieval: { type: 'cross_functional', min_overlap: 2, include_universal: true, production_only: true, limit: 100 }, selected_source_ids: xfSources } }),
  }
  return Object.freeze({ ...all, trusted_selector: Object.freeze(Object.fromEntries(families.map(family => [family, all[family].trusted]))) })
}
