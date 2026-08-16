import { dirname, join } from 'node:path'
import { resolveDesignEvidence } from '../../../../scripts/lib/frozenEvidence/designEvidencePolicy.mjs'

const fail = message => { throw new Error(`CAMPAIGN_CORPUS_PUBLICATION: ${message}`) }
const families = Object.freeze(['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const object = value => value && typeof value === 'object' && !Array.isArray(value)

const featureDecision = ({ campaign, caseId }) => {
  let decision
  try { decision = JSON.parse(campaign.captureContracts?.[caseId]?.research_selector_input?.raw_decision) } catch { fail(`pinned feature decision is invalid for ${caseId}`) }
  const applicability = decision?.entry?.capability_applicability
  if (decision?.schema_version !== 1 || decision?.feature_key !== caseId || !object(decision?.entry) || !['required', 'not-applicable'].includes(applicability)) fail(`pinned feature decision is invalid for ${caseId}`)
  return decision.entry
}

const expectedStatus = ({ campaign, caseId, lane, family }) => {
  if (['jira', 'github', 'wiki_knowledge', 'xf_knowledge'].includes(family)) return 'frozen'
  if (['confluence', 'figma'].includes(family)) {
    if (!campaign.designSources) return null
    const policy = resolveDesignEvidence({ lane, laneContract: campaign.laneContracts?.[lane] })
    if (policy === 'excluded') return 'not_applicable'
    if (policy === 'required') return 'frozen'
    if (family === 'figma' && !campaign.designSources?.[caseId]?.figma_url) return 'not_applicable'
    return 'frozen'
  }
  if (!campaign.captureContracts) return null
  const task = campaign.captureContracts?.[caseId]?.research_selector_input?.task ?? {}
  if (family === 'capability') return featureDecision({ campaign, caseId }).capability_applicability === 'required' ? 'frozen' : 'not_applicable'
  if (family === 'knowledge_pack') return task.knowledge_pack_key ? 'frozen' : 'not_applicable'
  if (family === 'deep_research') return campaign.captureContracts?.[caseId]?.google_maps_research || task.deep_research_topics?.length ? 'frozen' : 'not_applicable'
  if (family === 'supplemental_research') return task.supplemental_confluence_jira_keys?.length ? 'frozen' : 'not_applicable'
  if (family === 'google_maps_research') return campaign.captureContracts?.[caseId]?.google_maps_research ? 'frozen' : 'not_applicable'
  if (family === 'reference_research') return 'not_applicable'
  return null
}

const assertManifest = ({ campaign, caseId, lane, row, files, hashBytes, root }) => {
  const coordinate = row.manifest_path.slice(`${root}/`.length)
  const bytes = files.get(coordinate); let manifest
  try { manifest = JSON.parse(bytes) } catch { fail(`projected manifest is invalid: ${caseId}/${lane}/${row.trial}`) }
  if (!bytes || hashBytes(bytes) !== row.manifest_digest || manifest.feature_id !== caseId || manifest.lane !== lane || manifest.trial !== row.trial) fail(`projected manifest binding drift: ${caseId}/${lane}/${row.trial}`)
  for (const family of ['google_maps_research', 'reference_research']) {
    const expected = expectedStatus({ campaign, caseId, lane, family })
    if (expected && manifest.families?.[family]?.status !== expected) fail(`manifest family disposition drift: ${caseId}/${lane}/${family}`)
  }
  const figmaReason = campaign.designSources?.[caseId]?.figma_not_applicable_reason
  if (figmaReason && manifest.families?.figma?.status === 'not_applicable' && manifest.families.figma.reason !== figmaReason) fail(`manifest Figma N/A reason drift: ${caseId}/${lane}`)
  for (const record of Object.values(manifest.families ?? {})) for (const file of (record?.status === 'frozen' ? (record.files ?? []) : [])) {
    if (file.audit_only === true || file.generator_visible === false || file.target_path?.startsWith('audit/') || /(?:jira_catalog|github_eligible_capture)\.json$/i.test(file.source_path ?? '')) fail(`audit evidence became generator-visible: ${caseId}/${lane}/${row.trial}`)
    const projected = files.get(join(dirname(coordinate), file.source_path))
    if (!projected || hashBytes(projected) !== file.sha256 || projected.length !== file.byte_size) fail(`projected manifest source drift: ${caseId}/${lane}/${row.trial}`)
  }
}

export const assertProjectedCampaign = ({ campaign, lanes, files, hashBytes, root }) => {
  for (const { caseId, lane, value } of lanes) {
    if (campaign.laneContracts?.[lane]) {
      const expectedTrials = campaign.laneContracts[lane].trials_required
      if (value.manifest_ledger.length !== expectedTrials || !value.manifest_ledger.every((row, index) => row.trial === index + 1)) fail(`trial topology drift: ${caseId}/${lane}`)
    }
    for (const family of families) {
      const expected = expectedStatus({ campaign, caseId, lane, family })
      if (expected && value.families[family]?.status !== expected) fail(`Stage 4 family disposition drift: ${caseId}/${lane}/${family}`)
    }
    const designEvidence = resolveDesignEvidence({ lane, laneContract: campaign.laneContracts?.[lane] })
    const figmaReason = campaign.designSources?.[caseId]?.figma_not_applicable_reason
    if (figmaReason && value.families.figma?.status === 'not_applicable' && value.families.figma.reason !== figmaReason) fail(`Figma N/A reason drift: ${caseId}/${lane}`)
    const expectedViews = designEvidence === 'excluded' ? [] : (campaign.designSources?.[caseId]?.figma_views ?? [])
    const actualViews = (value.figma?.view_digests ?? []).map(row => row.requested_view).sort()
    if (campaign.designSources && JSON.stringify(actualViews) !== JSON.stringify([...expectedViews].sort())) fail(`Figma inventory drift: ${caseId}/${lane}`)
    for (const row of value.manifest_ledger) assertManifest({ campaign, caseId, lane, row, files, hashBytes, root })
  }
}
