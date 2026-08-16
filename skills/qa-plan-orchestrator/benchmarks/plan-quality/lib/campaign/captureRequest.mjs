import { createHash } from 'node:crypto'

const failure = message => { throw new Error(`CAPTURE_REQUEST: ${message}`) }
const object = value => value && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.trim().length > 0
const url = value => text(value) && /^https:\/\//.test(value)
const canonicalize = value => Array.isArray(value) ? value.map(canonicalize) : object(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])])) : value
const immutable = value => Object.freeze(structuredClone(value))

export const captureRequestDigest = request => createHash('sha256').update(JSON.stringify(canonicalize(request))).digest('hex')

export const validateCaptureRequest = (request, { caseId } = {}) => {
  if (!object(request) || request.schema_version !== 1) failure('schema_version 1 is required')
  if (!text(caseId) || request.jira_key !== caseId) failure('Jira key must match --case')
  if (!text(request.as_of) || Number.isNaN(Date.parse(request.as_of))) failure('as_of must be an ISO timestamp')
  const decision = request.feature_decision
  if (!object(decision) || !['net-new', 'enhancement', 'parity-port'].includes(decision.feature_type) || !['required', 'not-applicable'].includes(decision.capability_applicability)) failure('feature_decision must declare feature_type and capability_applicability')
  if (decision.capability_applicability === 'required' && !text(decision.legacy_reference)) failure('required capability feature_decision needs legacy_reference')
  if (!url(request.design_url)) failure('design_url must be an HTTPS URL')
  const figma = request.figma
  const figmaNotApplicable = object(figma) && figma.not_applicable === true && text(figma.reason)
  const figmaCapture = object(figma) && url(figma.url) && Array.isArray(figma.view_ids) && figma.view_ids.length > 0 && figma.view_ids.every(text)
  if (!figmaNotApplicable && !figmaCapture) failure('figma URL and non-empty view_ids, or a justified not_applicable, are required')
  if (request.research_hints !== undefined && !object(request.research_hints)) failure('research_hints must be an object when supplied')
  return immutable(request)
}
