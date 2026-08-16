import { describe, expect, it } from 'vitest'
import { buildCampaignCaptureManifest, buildCampaignCapturePreparation, buildCampaignCaptureRequest, CAPTURE_FAMILIES, captureManifestPath, capturePreparationPath } from '../../../../scripts/lib/frozenEvidence/campaignCapture.mjs'

const config = Object.freeze({
  id: 'fixture-campaign', cases: ['BCVE-6124'], lanes: ['unified'],
  laneContracts: { unified: { trials_required: 3, design_evidence: 'retrospective' } },
  designSources: { 'BCVE-6124': { se_url: 'https://example.test/se', figma_url: 'https://example.test/figma', figma_views: ['16:100'] } },
  captureContracts: { 'BCVE-6124': { as_of: '2026-08-10T00:00:00.000Z', google_maps_research: { provider: 'tavily', query: 'Google Maps JavaScript API documentation site:developers.google.com/maps', source_url_prefix: 'https://developers.google.com/maps/' } } },
  qpoCommit: 'a'.repeat(40),
})

describe('campaign capture relay manifest', () => {
  it('isolates case-scoped relay and preparation paths while retaining campaign-wide defaults', async () => {
    const outputRoot = '/tmp/capture-contract'
    const caseId = 'BCVE-6124'
    const manifestPath = captureManifestPath(outputRoot, caseId)
    const preparationPath = capturePreparationPath(outputRoot, caseId)
    const preparation = buildCampaignCapturePreparation({ config, outputRoot, manifestPath, preparationPath })
    const request = buildCampaignCaptureRequest({ config, outputRoot, caseId, lane: 'unified', family: 'jira_catalog', preparation, manifestPath, preparationPath })
    const manifest = await buildCampaignCaptureManifest({ config, outputRoot, preparation, manifestPath, preparationPath })

    expect(request.dispatch.args.manifest_path).toBe('/tmp/capture-contract/preparation/cases/BCVE-6124/capture-manifest.json')
    expect(request.dispatch.args.relay_contract.preparation_path).toBe('/tmp/capture-contract/preparation/cases/BCVE-6124/capture-contract.json')
    expect(request.dispatch.args.worker_command).toContain(`--manifest ${manifestPath}`)
    expect(manifest.requests[0].dispatch.args.manifest_path).toBe(manifestPath)
    expect(captureManifestPath(outputRoot)).toBe('/tmp/capture-contract/preparation/capture-manifest.json')
    expect(capturePreparationPath(outputRoot)).toBe('/tmp/capture-contract/preparation/capture-contract.json')
  })

  it('gives every ordered family a complete executable, parent-attested worker contract', async () => {
    const outputRoot = '/tmp/capture-contract'
    const manifest = await buildCampaignCaptureManifest({ config, outputRoot })

    expect(manifest.requests).toHaveLength(1)
    for (const family of CAPTURE_FAMILIES) {
      const request = buildCampaignCaptureRequest({ config, outputRoot, caseId: 'BCVE-6124', lane: 'unified', family })
      const args = request.dispatch.args
      expect(args).toMatchObject({
        manifest_path: '/tmp/capture-contract/preparation/capture-manifest.json', provider_response_path: expect.stringContaining('.provider-response.json'),
        output_file: expect.stringContaining(request.family === 'input_lock' ? 'lane-lock.json' : `${request.family}.json`),
        qpo_commit: 'a'.repeat(40), parent_receipt_rule: 'The Codex parent alone writes the standard dispatch receipt and no-replace output-attestation sidecar after validating this output digest.',
      })
      expect(args.worker_command).toContain('campaignCaptureWorker.mjs')
      expect(args.worker_command).toContain(`--family ${request.family}`)
      expect(args.task).toContain(args.worker_command)
      if (family === 'jira_catalog' || family === 'github_eligible_capture') {
        expect(args.provider_adapter_command).toContain(family === 'jira_catalog' ? 'jiraProviderAdapter.mjs' : 'githubProviderAdapter.mjs')
        expect(args.provider_adapter_command).toContain(`--case ${request.case_id}`)
        expect(args.provider_adapter_command).toContain(`--lane ${request.lane}`)
        expect(args.provider_adapter_command).toContain(args.provider_response_path)
        expect(args.task).toContain(`Run exactly: ${args.provider_adapter_command}`)
      } else expect(args.provider_adapter_command).toBeNull()
      expect(args.task).toMatch(/Never write, modify, or attest a dispatch receipt/i)
      expect(args.task).not.toMatch(/cases_manifest|answer.?sets?/i)
      expect(args.task).toContain(args.relay_contract.request_digest)
      expect(args.source_coordinates).toEqual(expect.objectContaining({ campaign: 'fixture-campaign', case_id: 'BCVE-6124', lane: 'unified', family: request.family, qpo_commit: 'a'.repeat(40) }))
      expect(args.source_contract).toEqual(expect.objectContaining({ as_of: '2026-08-10T00:00:00.000Z', jira: { root_key: 'BCVE-6124' } }))
      if (family === 'figma') expect(args.source_contract.figma).toEqual({ source_url: 'https://example.test/figma', requested_view_ids: ['16:100'] })
      if (family === 'deep_research') expect(args.source_contract.research).toEqual({ google_maps: { provider: 'tavily', query: 'Google Maps JavaScript API documentation site:developers.google.com/maps', source_url_prefix: 'https://developers.google.com/maps/' } })
      if (family === 'confluence_se') {
        expect(args.task).toContain('provider-artifacts/confluence/exported-body.md')
        expect(args.task).toContain('exported_body')
      }
      if (family === 'figma') {
        expect(args.task).toContain('provider-artifacts/figma/16%3A100.png')
        expect(args.task).toContain('requested_view')
        expect(args.task).toContain('byte_size')
      }
      expect(args.relay_contract).toEqual(expect.objectContaining({ manifest_path: args.manifest_path, request_digest: expect.stringMatching(/^[a-f0-9]{64}$/) }))
    }
  })

  it('instructs an explicitly excluded design capture to publish a justified N/A', () => {
    const excludedConfig = { ...config, laneContracts: { unified: { trials_required: 3, design_evidence: 'excluded' } } }
    for (const family of ['confluence_se', 'figma']) {
      const task = buildCampaignCaptureRequest({ config: excludedConfig, outputRoot: '/tmp/capture-contract', caseId: 'BCVE-6124', lane: 'unified', family }).dispatch.args.task
      expect(task).toContain('not_applicable:true')
      expect(task).toContain('configured policy excludes design evidence')
    }
  })

  it('emits executable QPO research instructions with pinned queries, selected sources, and native artifacts', () => {
    const selectedConfig = {
      ...config,
      captureContracts: { 'BCVE-6124': { as_of: '2026-08-10T00:00:00.000Z', research_selector_input: {
        raw_decision: JSON.stringify({ schema_version: 1, feature_key: 'BCVE-6124', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' } }),
        task: { wiki_query_sources: [{ source: 'feature_key', text: 'BCVE-6124' }], wiki_selected_source_ids: ['maps-article'], supplemental_confluence_jira_keys: ['BCVE-6124'], supplemental_confluence_page_ids: ['12345'] },
      } } },
    }
    const wiki = buildCampaignCaptureRequest({ config: selectedConfig, outputRoot: '/tmp/capture-contract', caseId: 'BCVE-6124', lane: 'unified', family: 'wiki_knowledge' }).dispatch.args.task
    expect(wiki).toContain('BCVE-6124')
    expect(wiki).toContain('maps-article')
    expect(wiki).toContain('payload.articles')
    expect(wiki).toContain('body_text')
    const supplemental = buildCampaignCaptureRequest({ config: selectedConfig, outputRoot: '/tmp/capture-contract', caseId: 'BCVE-6124', lane: 'unified', family: 'supplemental_research' }).dispatch.args.task
    expect(supplemental).toContain('12345')
    expect(supplemental).toContain('ordinary_artifacts')
    const capability = buildCampaignCaptureRequest({ config: selectedConfig, outputRoot: '/tmp/capture-contract', caseId: 'BCVE-6124', lane: 'unified', family: 'capability' }).dispatch.args.task
    expect(capability).toContain('not_applicable:true')
    expect(capability).toContain('capability_applicability=not-applicable')
  })
})
