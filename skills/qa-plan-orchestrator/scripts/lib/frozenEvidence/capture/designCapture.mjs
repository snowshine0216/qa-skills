import { resolveDesignEvidence } from '../designEvidencePolicy.mjs'

const SHA = /^[0-9a-f]{64}$/
const freeze = value => Object.freeze(structuredClone(value))
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: design ${message}`) }
const canBeNa = ({ lane, family, case_id: caseId, design_evidence: designEvidence }) => {
  const policy = resolveDesignEvidence({ lane, designEvidence })
  return policy === 'excluded' || (policy === 'retrospective' && family === 'figma' && caseId === 'BCFR-4963')
}

export const renderDesignCapture = payload => {
  const family = payload?.family
  if (!['confluence_se', 'figma'].includes(family)) fail('family is invalid')
  if (payload.not_applicable === true) {
    if (!canBeNa(payload) || typeof payload.reason !== 'string' || !payload.reason.trim()) fail('N/A is not justified or required design evidence is missing')
    return freeze({ ...payload })
  }
  if (typeof payload?.source_url !== 'string' || !payload.source_url) fail('source URL is required')
  const views = payload.views ?? payload.requested_views
  if (family === 'figma' && (!Array.isArray(views) || views.length === 0)) fail('required requested views are missing')
  if (family === 'confluence_se' && (!Array.isArray(views) || views.length === 0) && !payload.exported_body) fail('complete exported body is required')
  if (!Array.isArray(views)) return freeze({ ...payload, views: [] })
  if (views.some(view => typeof view?.requested_view !== 'string' || !view.requested_view || typeof view?.captured_view !== 'string' || !view.captured_view || !SHA.test(view?.bytes_sha256 ?? ''))) fail('every requested view needs a captured view and SHA-256 digest')
  const requested = payload.requested_view_ids
  if (Array.isArray(requested) && [...requested].sort().join(',') !== [...views.map(view => view.requested_view)].sort().join(',')) fail('every requested view must be captured')
  return freeze({ ...payload, views: [...views].sort((left, right) => left.requested_view.localeCompare(right.requested_view)) })
}
