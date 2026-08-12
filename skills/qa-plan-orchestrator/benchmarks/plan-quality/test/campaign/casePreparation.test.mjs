import { describe, expect, it } from 'vitest'
import { CAPTURE_FAMILIES } from '../../../../scripts/lib/frozenEvidence/campaignCapture.mjs'
import { captureRequestDigest, createCasePreparation, validateCaptureAuthorization, validateCaptureRequest } from '../../lib/campaign/casePreparation.mjs'

const campaign = Object.freeze({
  id: 'future-cohort', cases: ['QAT-9001'], lanes: ['unified'],
  laneContracts: { unified: { trials_required: 3, design_evidence: 'retrospective' } },
  designSources: { 'QAT-9001': { se_url: 'https://example.test/design', figma_url: 'https://example.test/figma', figma_capture_required: true, figma_views: ['16:100'] } },
  captureContracts: { 'QAT-9001': {
    as_of: '2026-08-10T00:00:00.000Z',
    research_selector_input: {
      raw_decision: JSON.stringify({ schema_version: 1, feature_key: 'QAT-9001', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' } }),
      task: { deep_research_topics: ['Maps docs'], wiki_selected_source_ids: ['maps-wiki'], xf_selected_source_ids: [] },
    },
  } }, qpoCommit: 'a'.repeat(40),
})
const request = Object.freeze({ schema_version: 1, jira_key: 'QAT-9001', as_of: '2026-08-10T00:00:00.000Z', feature_decision: { feature_type: 'net-new', capability_applicability: 'not-applicable' }, design_url: 'https://example.test/design', figma: { url: 'https://example.test/figma', view_ids: ['16:100'] }, research_hints: { deep_research_topics: ['Maps docs'] } })
const authorization = Object.freeze({ schema_version: 1, campaign: campaign.id, case_id: 'QAT-9001', request_digest: captureRequestDigest(request), lanes: campaign.lanes, families: CAPTURE_FAMILIES, authorized_at: '2026-08-11T00:00:00.000Z', operator_id: 'xuyin', authority_source: 'DURABLE-STORAGE-PLAN-APPROVAL + RECAPTURE-AUTHORIZATION', no_replace: true, authorization: 'RECAPTURE-AUTHORIZATION' })

describe('case preparation', () => {
  it('validates and hash-binds the requested feature, design, Figma, and research coordinates', () => {
    expect(validateCaptureRequest(request, { caseId: 'QAT-9001' })).toMatchObject({ jira_key: 'QAT-9001', figma: { view_ids: ['16:100'] } })
    expect(validateCaptureAuthorization(authorization, { campaign, caseId: 'QAT-9001', request })).toMatchObject({ request_digest: captureRequestDigest(request) })
    expect(() => validateCaptureRequest({ ...request, jira_key: 'OTHER' }, { caseId: 'QAT-9001' })).toThrow(/Jira key/i)
    expect(() => validateCaptureAuthorization({ ...authorization, request_digest: 'b'.repeat(64) }, { campaign, caseId: 'QAT-9001', request })).toThrow(/digest/i)
    expect(validateCaptureRequest({ ...request, jira_key: 'BCFR-4963', figma: { not_applicable: true, reason: 'No approved Figma design exists for this feature.' } }, { caseId: 'BCFR-4963' })).toMatchObject({ figma: { not_applicable: true } })
    expect(() => validateCaptureRequest({ ...request, feature_decision: { feature_type: 'parity-port', capability_applicability: 'required' } }, { caseId: 'QAT-9001' })).toThrow(/legacy_reference/i)
    expect(() => validateCaptureAuthorization({ ...authorization, no_replace: false }, { campaign, caseId: 'QAT-9001', request })).toThrow(/no_replace/i)
  })

  it.each([
    ['cutoff', { ...request, as_of: '2026-08-09T00:00:00.000Z' }],
    ['feature decision', { ...request, feature_decision: { feature_type: 'enhancement', capability_applicability: 'not-applicable' } }],
    ['design', { ...request, design_url: 'https://example.test/other-design' }],
    ['Figma', { ...request, figma: { ...request.figma, view_ids: ['other-view'] } }],
    ['research selector', { ...request, research_hints: { deep_research_topics: ['different'] } }],
  ])('rejects a %s override of the approved Stage-4 campaign contract', async (_label, changed) => {
    const preparation = createCasePreparation({ readFile: async () => undefined, writeFile: async () => {}, mkdir: async () => {}, buildPreparation: () => ({ contracts: [] }), buildManifest: async () => ({ requests: [] }) })
    await expect(preparation.prepare({ campaign, outputRoot: '/tmp/campaign', caseId: 'QAT-9001', request: changed, authorization: { ...authorization, request_digest: captureRequestDigest(changed) } })).rejects.toThrow(/approved|pinned|contract/i)
  })

  it('rejects a Figma N/A reason that differs from the authorized campaign declaration', async () => {
    const reason = 'No approved Figma design exists for QAT-9001.'
    const naCampaign = { ...campaign, designSources: { 'QAT-9001': { se_url: request.design_url, figma_url: null, figma_not_applicable_reason: reason } } }
    const changed = { ...request, figma: { not_applicable: true, reason: 'A different reason.' } }
    const changedAuthorization = { ...authorization, request_digest: captureRequestDigest(changed) }
    const preparation = createCasePreparation({ readFile: async () => undefined, writeFile: async () => {}, mkdir: async () => {}, buildPreparation: () => ({ contracts: [{ case_id: 'QAT-9001', lane: 'unified', family: 'figma' }] }), buildManifest: async () => ({ requests: [] }) })

    await expect(preparation.prepare({ campaign: naCampaign, outputRoot: '/tmp/campaign', caseId: 'QAT-9001', request: changed, authorization: changedAuthorization })).rejects.toThrow(/Figma N\/A reason/i)
  })

  it('uses one immutable request to emit every ordered contract for an unrelated configured Jira ticket', async () => {
    const files = new Map()
    const write = async (path, bytes, options = {}) => { if (options.flag === 'wx' && files.has(path)) { const error = new Error('exists'); error.code = 'EEXIST'; throw error } files.set(path, bytes) }
    const read = async path => files.get(path)
    const directories = []
    let receivedConfig
    let receivedManifestPath
    const preparation = createCasePreparation({ readFile: read, writeFile: write, mkdir: async path => directories.push(path), buildPreparation: ({ config, manifestPath }) => {
      receivedConfig = config; receivedManifestPath = manifestPath
      return { contracts: config.lanes.flatMap(lane => CAPTURE_FAMILIES.map(family => ({ case_id: config.cases[0], lane, family }))) }
    }, buildManifest: async ({ config, preparation: contract, manifestPath }) => ({ manifestPath, requests: contract.contracts.filter(row => row.case_id === config.cases[0]) }) })
    const result = await preparation.prepare({ campaign, outputRoot: '/tmp/campaign', caseId: 'QAT-9001', request, authorization })
    expect(result.case_contracts).toHaveLength(11)
    expect(result.case_contracts.map(row => row.family)).toEqual([...CAPTURE_FAMILIES])
    expect(result.provenance.request_digest).toBe(captureRequestDigest(request))
    expect(files.has('/tmp/campaign/preparation/cases/QAT-9001/capture-request.json')).toBe(true)
    expect(files.has('/tmp/campaign/preparation/cases/QAT-9001/selector-provenance.json')).toBe(true)
    expect(files.has('/tmp/campaign/preparation/cases/QAT-9001/capture-plan.json')).toBe(true)
    expect(files.has('/tmp/campaign/preparation/cases/QAT-9001/capture-contract.json')).toBe(true)
    expect(files.has('/tmp/campaign/preparation/cases/QAT-9001/capture-manifest.json')).toBe(true)
    expect(directories).toContain('/tmp/campaign/preparation/cases/QAT-9001')
    expect(JSON.parse(files.get('/tmp/campaign/preparation/cases/QAT-9001/selector-provenance.json')).research_selector_input.raw_decision).toContain('capability_applicability')
    expect(receivedManifestPath).toBe('/tmp/campaign/preparation/cases/QAT-9001/capture-manifest.json')
    expect(receivedConfig.captureContracts['QAT-9001'].research_selector_input.task).toEqual(campaign.captureContracts['QAT-9001'].research_selector_input.task)
    expect(receivedConfig.captureContracts['QAT-9001'].research_selector_input.task.wiki_selected_source_ids).toEqual(['maps-wiki'])
  })

  it('resumes idempotently and never creates a campaign lock or trial state', async () => {
    const files = new Map()
    const write = async (path, bytes, options = {}) => { if (options.flag === 'wx' && files.has(path)) { const error = new Error('exists'); error.code = 'EEXIST'; throw error } files.set(path, bytes) }
    const read = async path => files.get(path)
    const preparation = createCasePreparation({ readFile: read, writeFile: write, mkdir: async () => {}, buildPreparation: () => ({ contracts: [{ case_id: 'QAT-9001', lane: 'unified', family: 'jira_catalog' }] }), buildManifest: async () => ({ requests: [] }) })
    const args = { campaign, outputRoot: '/tmp/campaign', caseId: 'QAT-9001', request, authorization }
    const first = await preparation.prepare(args); const second = await preparation.prepare(args)
    expect(second).toEqual(first)
    expect([...files.keys()].some(path => /inputs\.lock|trials/.test(path))).toBe(false)
    const changedRequest = { ...request, as_of: '2026-08-09T00:00:00.000Z' }
    await expect(preparation.prepare({ ...args, request: changedRequest, authorization: { ...authorization, request_digest: captureRequestDigest(changedRequest) } })).rejects.toThrow(/changed|differs/i)
  })
})
