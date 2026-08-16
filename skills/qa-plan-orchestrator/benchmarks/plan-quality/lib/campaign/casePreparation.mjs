import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { validateCaptureAuthorization } from './captureAuthorization.mjs'
import { captureRequestDigest, validateCaptureRequest } from './captureRequest.mjs'

const failure = message => { throw new Error(`CASE_PREPARATION: ${message}`) }
const canonicalize = value => Array.isArray(value) ? value.map(canonicalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])])) : value
const digest = value => createHash('sha256').update(JSON.stringify(canonicalize(value))).digest('hex')
const bytes = value => `${JSON.stringify(value, null, 2)}\n`
const immutable = value => Object.freeze(structuredClone(value))
const sameBytes = (actual, expected) => actual === undefined || actual === expected
const caseRoot = (outputRoot, caseId) => join(outputRoot, 'preparation', 'cases', caseId)
const same = (left, right) => digest(left) === digest(right)
const object = value => value && typeof value === 'object' && !Array.isArray(value)
const confirms = (confirmation, approved) => {
  if (Array.isArray(confirmation)) return Array.isArray(approved) && same(confirmation, approved)
  if (!object(confirmation)) return same(confirmation, approved)
  return object(approved) && Object.entries(confirmation).every(([key, value]) => Object.hasOwn(approved, key) && confirms(value, approved[key]))
}
const approvedDecision = ({ campaign, caseId }) => {
  const raw = campaign.captureContracts?.[caseId]?.research_selector_input?.raw_decision
  try {
    const parsed = JSON.parse(raw)
    if (parsed?.feature_key !== caseId || !object(parsed?.entry)) failure(`approved feature decision is missing for ${caseId}`)
    return parsed.entry
  } catch (error) {
    if (String(error?.message ?? error).startsWith('CASE_PREPARATION:')) throw error
    failure(`approved feature decision is missing for ${caseId}`)
  }
}
const assertPinnedRequest = ({ campaign, caseId, request }) => {
  const capture = campaign.captureContracts?.[caseId]
  const design = campaign.designSources?.[caseId]
  if (!capture || !design || !object(capture.research_selector_input?.task)) failure(`approved Stage-4 contract is incomplete for ${caseId}`)
  if (request.as_of !== capture.as_of) failure('requested cutoff differs from the approved Stage-4 contract')
  if (!same(request.feature_decision, approvedDecision({ campaign, caseId }))) failure('requested feature decision differs from the approved Stage-4 contract')
  if (request.design_url !== design.se_url) failure('requested design source differs from the approved Stage-4 contract')
  const approvedFigma = design.figma_url
    ? { url: design.figma_url, view_ids: design.figma_views }
    : { not_applicable: true }
  const requestedFigma = request.figma.not_applicable === true ? { not_applicable: true } : { url: request.figma.url, view_ids: request.figma.view_ids }
  if (!same(requestedFigma, approvedFigma)) failure('requested Figma capture differs from the approved Stage-4 contract')
  if (request.figma.not_applicable === true && design.figma_not_applicable_reason && request.figma.reason !== design.figma_not_applicable_reason) failure('requested Figma N/A reason differs from the approved Stage-4 contract')
  if (request.research_hints !== undefined && !confirms(request.research_hints, capture.research_selector_input.task)) failure('requested research selector differs from the approved Stage-4 contract')
  return request
}
const researchSelectorInput = ({ campaign, caseId }) => structuredClone(campaign.captureContracts[caseId].research_selector_input)
const campaignConfig = ({ campaign, caseId }) => Object.freeze({ ...campaign, cases: Object.freeze([caseId]) })
const selectorProvenance = ({ campaign, caseId, request, authorization }) => ({ schema_version: 1, kind: 'qpo-case-selector-provenance', campaign: campaign.id, case_id: caseId, request_digest: captureRequestDigest(request), authorization_digest: digest(authorization), as_of: request.as_of, feature_decision: request.feature_decision, design: { source_url: request.design_url }, figma: request.figma.not_applicable === true ? { not_applicable: true, reason: request.figma.reason } : { source_url: request.figma.url, requested_view_ids: request.figma.view_ids }, research_hints: request.research_hints ?? {}, research_selector_input: researchSelectorInput({ campaign, caseId }) })

const persistNoReplace = async ({ readFile, writeFile }, path, value) => {
  const expected = bytes(value); const existing = await readFile(path, 'utf8').catch(error => error?.code === 'ENOENT' ? undefined : Promise.reject(error))
  if (!sameBytes(existing, expected)) failure(`persisted provenance changed at ${path}`)
  if (existing !== undefined) return
  try { await writeFile(path, expected, { flag: 'wx' }) } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const raced = await readFile(path, 'utf8')
    if (raced !== expected) failure(`persisted provenance changed at ${path}`)
  }
}

export { captureRequestDigest, validateCaptureAuthorization, validateCaptureRequest }

export const createCasePreparation = ({ readFile, writeFile, mkdir, buildPreparation, buildManifest } = {}) => {
  if (![readFile, writeFile, mkdir, buildPreparation, buildManifest].every(fn => typeof fn === 'function')) failure('filesystem and capture-contract boundaries are required')
  const prepare = async ({ campaign, outputRoot, caseId, request, authorization } = {}) => {
    if (!outputRoot?.startsWith('/')) failure('outputRoot must be absolute')
    const validRequest = assertPinnedRequest({ campaign, caseId, request: validateCaptureRequest(request, { caseId }) })
    const validAuthorization = validateCaptureAuthorization(authorization, { campaign, caseId, request: validRequest })
    const root = caseRoot(outputRoot, caseId)
    const provenance = selectorProvenance({ campaign, caseId, request: validRequest, authorization: validAuthorization })
    await mkdir(root, { recursive: true })
    await persistNoReplace({ readFile, writeFile }, join(root, 'capture-request.json'), validRequest)
    await persistNoReplace({ readFile, writeFile }, join(root, 'capture-authorization.json'), validAuthorization)
    await persistNoReplace({ readFile, writeFile }, join(root, 'selector-provenance.json'), provenance)
    const config = campaignConfig({ campaign, caseId })
    const manifestPath = join(root, 'capture-manifest.json')
    const preparationPath = join(root, 'capture-contract.json')
    const preparation = immutable(buildPreparation({ config, outputRoot, manifestPath, preparationPath }))
    const caseContracts = preparation.contracts.filter(contract => contract.case_id === caseId)
    if (caseContracts.length === 0) failure(`capture contract has no rows for ${caseId}`)
    await persistNoReplace({ readFile, writeFile }, preparationPath, preparation)
    await persistNoReplace({ readFile, writeFile }, join(root, 'capture-plan.json'), { schema_version: 1, campaign: campaign.id, case_id: caseId, request_digest: captureRequestDigest(validRequest), contract_digest: digest(caseContracts), contracts: caseContracts })
    const manifest = immutable(await buildManifest({ config, outputRoot, preparation, manifestPath, preparationPath }))
    await writeFile(manifestPath, bytes(manifest))
    return immutable({ pending: manifest.requests?.length > 0, provenance, preparation, case_contracts: caseContracts, manifest, manifest_path: manifestPath, spawn_manifests: manifest.requests?.length > 0 ? [manifestPath] : [] })
  }
  return Object.freeze({ prepare })
}
