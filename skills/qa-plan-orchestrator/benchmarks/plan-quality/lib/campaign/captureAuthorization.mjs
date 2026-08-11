import { CAPTURE_FAMILIES } from '../../../../scripts/lib/frozenEvidence/campaignCapture.mjs'
import { captureRequestDigest } from './captureRequest.mjs'

const failure = message => { throw new Error(`CAPTURE_AUTHORIZATION: ${message}`) }
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const immutable = value => Object.freeze(structuredClone(value))

export const validateCaptureAuthorization = (authorization, { campaign, caseId, request } = {}) => {
  if (!authorization || typeof authorization !== 'object' || Array.isArray(authorization) || authorization.schema_version !== 1) failure('schema_version 1 is required')
  if (authorization.campaign !== campaign?.id || authorization.case_id !== caseId) failure('campaign and case must match the requested preparation')
  if (authorization.request_digest !== captureRequestDigest(request)) failure('request digest does not bind the capture request')
  if (!same(authorization.lanes, campaign?.lanes) || !same(authorization.families, CAPTURE_FAMILIES)) failure('authorization must cover every configured lane and ordered capture family')
  if (typeof authorization.authorized_at !== 'string' || Number.isNaN(Date.parse(authorization.authorized_at))) failure('authorized_at must be an ISO timestamp')
  if (typeof authorization.operator_id !== 'string' || !authorization.operator_id.trim()) failure('operator_id is required')
  if (typeof authorization.authority_source !== 'string' || !authorization.authority_source.trim()) failure('authority_source is required')
  if (authorization.no_replace !== true) failure('no_replace must be true')
  if (typeof authorization.authorization !== 'string' || !authorization.authorization.includes('RECAPTURE-AUTHORIZATION')) failure('explicit recapture authorization is required')
  return immutable(authorization)
}
