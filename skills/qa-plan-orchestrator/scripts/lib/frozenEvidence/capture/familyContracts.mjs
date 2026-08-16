import { dirname } from 'node:path'
import { buildLaneLock } from './laneLock.mjs'
import { renderJiraCatalog } from './jiraCatalog.mjs'
import { renderGithubEligibleCapture } from './githubEligibleCapture.mjs'
import { renderDesignCapture } from './designCapture.mjs'
import { bindConfluenceExport, bindFigmaFrames } from './designStorage.mjs'
import {
  bindReviewedResearchBodies,
  renderKnowledgeResearchCapture,
  validateAuthoritativeGoogleMapsResearch,
  validateAuthoritativeResearchBodies,
  validateQpoResearchAuthority,
} from './knowledgeResearchCapture.mjs'
import { designEvidenceExcluded, resolveDesignEvidence } from '../designEvidencePolicy.mjs'

const immutable = value => Object.freeze(structuredClone(value))
const researchFamilies = new Set(['wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/
const researchNotApplicable = ({ payload, authority }) => {
  if (authority?.not_applicable !== true) return null
  if (payload?.not_applicable !== true || payload.reason !== authority.reason) {
    throw new Error('CAMPAIGN_CAPTURE: research N/A does not match the authoritative source contract')
  }
  return { not_applicable: true, reason: authority.reason }
}
const validateSelectedArticles = ({ family, payload, authority }) => {
  if (family !== 'wiki_knowledge' && family !== 'xf_knowledge') return
  if (!Array.isArray(payload?.articles)) throw new Error(`CAMPAIGN_CAPTURE: ${family} article selection is required`)
  const expected = (authority.source_selection ?? []).filter(row => row.required).map(row => row.source_id).sort()
  const actual = payload.articles.map(row => row?.slug ?? row?.source_id).sort()
  const reviewed = (payload.selection_ledger ?? []).map(row => row?.source_id).sort()
  if (JSON.stringify(actual) !== JSON.stringify(expected) || JSON.stringify(reviewed) !== JSON.stringify(expected)) throw new Error(`CAMPAIGN_CAPTURE: ${family} article selection does not match the QPO selector`)
  for (const article of payload.articles) {
    const selected = payload.selection_ledger.find(row => row.source_id === (article.slug ?? article.source_id))
    if (typeof article.body !== 'string' || selected?.body_text !== article.body) throw new Error(`CAMPAIGN_CAPTURE: ${family} article body does not match its reviewed source`)
  }
}

export const validateInputLockCaptureTime = ({ payload, sourceContract }) => {
  if (payload?.as_of !== sourceContract?.as_of) throw new Error('CAMPAIGN_CAPTURE: input-lock cutoff does not match the authoritative source contract')
  if (!ISO.test(payload?.captured_at ?? '') || !Number.isFinite(Date.parse(payload.captured_at))) throw new Error('CAMPAIGN_CAPTURE: input-lock captured_at must be a valid ISO capture time')
  return payload.captured_at
}

const renderLaneLock = async ({ envelope, request }) => {
  const contract = request?.source_contract?.lane_contract
  const payload = envelope?.payload ?? {}
  const capturedAt = validateInputLockCaptureTime({ payload, sourceContract: request.source_contract })
  return buildLaneLock({
    outputRoot: request.outputRoot,
    caseId: request.caseId,
    lane: request.lane,
    laneContract: contract,
    googleMapsResearch: request.source_contract?.research?.google_maps ?? null,
    asOf: payload.as_of,
    capturedAt,
    qpoCommit: request.qpo_commit,
    repositoryRoot: request.repositoryRoot,
    readPinnedGitTree: request.readPinnedGitTree,
  })
}
const validateFigmaContract = ({ payload, contract, lane }) => {
  if (designEvidenceExcluded({ lane, laneContract: contract?.lane_contract })) return
  const figma = contract?.figma
  if (!figma?.source_url) return
  if (payload?.source_url !== figma.source_url) throw new Error('CAMPAIGN_CAPTURE: Figma source URL does not match the authoritative contract')
  const actual = [...(payload?.views ?? []).map(view => view?.requested_view).filter(Boolean)].sort()
  const expected = [...figma.requested_view_ids].sort()
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('CAMPAIGN_CAPTURE: Figma views do not match the authoritative contract')
}
const validateConfluenceContract = ({ payload, contract, lane }) => {
  if (designEvidenceExcluded({ lane, laneContract: contract?.lane_contract }) || payload?.not_applicable === true) return
  const sourceUrl = contract?.confluence?.source_url
  if (!sourceUrl || payload?.source_url !== sourceUrl) throw new Error('CAMPAIGN_CAPTURE: Confluence source URL does not match the authoritative contract')
}
const bindDesignShadowBytes = async ({ family, payload, request }) => {
  if (designEvidenceExcluded({ lane: request?.lane, laneContract: request?.source_contract?.lane_contract }) || payload?.not_applicable === true || !request?.outputRoot) return payload
  const artifactRoot = request.outputPath ? dirname(request.outputPath) : request.outputRoot
  if (family === 'confluence_se') {
    const bound = await bindConfluenceExport({ outputRoot: artifactRoot, sourceUrl: payload?.source_url, expectedSourceUrl: request.source_contract?.confluence?.source_url, exportedBody: payload?.exported_body })
    return { ...payload, ...bound }
  }
  const bound = await bindFigmaFrames({ outputRoot: artifactRoot, sourceUrl: payload?.source_url, expectedSourceUrl: request.source_contract?.figma?.source_url, requestedViewIds: request.source_contract?.figma?.requested_view_ids, views: payload?.views ?? payload?.requested_views })
  return { ...payload, ...bound }
}

export const renderFamily = async ({ family, envelope, request = {} }) => {
  const payload = envelope?.payload
  let provider
  if (family === 'jira_catalog') provider = renderJiraCatalog(payload, request.source_contract)
  else if (family === 'github_eligible_capture') provider = renderGithubEligibleCapture(payload)
  else if (family === 'confluence_se' || family === 'figma') {
    if (family === 'figma') validateFigmaContract({ payload, contract: request.source_contract, lane: request.lane })
    if (family === 'confluence_se') validateConfluenceContract({ payload, contract: request.source_contract, lane: request.lane })
    const boundPayload = await bindDesignShadowBytes({ family, payload, request })
    provider = renderDesignCapture({ ...boundPayload, family, lane: request.lane, case_id: request.caseId, design_evidence: resolveDesignEvidence({ lane: request.lane, laneContract: request.source_contract?.lane_contract }) })
  }
  else if (researchFamilies.has(family)) {
    const mapsAuthority = family === 'deep_research' ? request.source_contract?.research?.google_maps : null
    const authority = mapsAuthority ?? request.source_contract?.research?.[family]
    if (!authority) throw new Error(`CAMPAIGN_CAPTURE: ${family} has no authoritative QPO research selection`)
    if (!mapsAuthority) validateQpoResearchAuthority({ authority, qpoCommit: request.qpo_commit, trustedSelector: request.source_contract?.research?.trusted_selector?.[family] })
    const notApplicable = researchNotApplicable({ payload, authority })
    if (notApplicable) provider = notApplicable
    else {
      const outputRoot = request.outputPath ? dirname(request.outputPath) : request.outputRoot
      validateSelectedArticles({ family, payload, authority })
      const boundPayload = await bindReviewedResearchBodies({ payload, outputRoot })
      provider = renderKnowledgeResearchCapture({ ...boundPayload, family }, { authority })
      await validateAuthoritativeResearchBodies({ provider, authority, sourceRoot: outputRoot })
      if (mapsAuthority) provider = Object.freeze({ ...provider, authoritative_google_maps: validateAuthoritativeGoogleMapsResearch({ payload: provider, authority }) })
    }
  }
  else if (family === 'input_lock') return renderLaneLock({ envelope, request })
  else throw new Error(`CAMPAIGN_CAPTURE: unknown family ${family}`)
  return immutable({ schema_version: 1, family, coordinates: envelope.coordinates, provider })
}
