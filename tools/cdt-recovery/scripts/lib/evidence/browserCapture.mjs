import { posix } from 'node:path'

const HASH = /^[a-f0-9]{64}$/
const MODES = new Set(['live', 'candidate-isolated'])
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const safePath = value => typeof value === 'string' && value.length > 0 && !posix.isAbsolute(value)
  && !value.includes('\\') && !value.split('/').includes('..') && posix.normalize(value) === value
const issue = (code, evidenceId, expected, actual) => ({ code, requirementId: null, evidenceId, expected, actual })
const sameUrl = (left, right) => { try { return new URL(left).href === new URL(right).href } catch { return false } }

export const adaptBrowserCapture = ({ capture, acceptedLimitation, requirement, stageId, bindings }) => {
  if (!isObject(capture) || capture.schema !== 'cdt-browser-capture/v1') {
    return { valid: false, issues: [issue('INVALID_BROWSER_CAPTURE', requirement?.id, 'cdt-browser-capture/v1 object', capture)], receipt: null }
  }
  const artifacts = Array.isArray(capture.artifacts) ? capture.artifacts : []
  const paths = artifacts.map(row => row?.path)
  const journeys = Array.isArray(capture.journeys) ? capture.journeys : []
  const journeyIds = journeys.map(row => row?.journeyId)
  const primary = journeys.find(row => row?.journeyId === capture.primaryJourneyId)
  const liveTruth = capture.mode !== 'live' || (capture.sourceMode === 'live' && capture.realInstanceAcceptance === true
    && capture.liveInstance?.status === 'observed' && Array.isArray(capture.unresolvedLimits) && capture.unresolvedLimits.length === 0)
  const issues = [
    ...(String(capture.stageId) === String(stageId) ? [] : [issue('BROWSER_CAPTURE_STAGE_MISMATCH', requirement?.id, stageId, capture.stageId)]),
    ...(capture.evidenceId === requirement?.id ? [] : [issue('BROWSER_CAPTURE_EVIDENCE_MISMATCH', requirement?.id, requirement?.id, capture.evidenceId)]),
    ...(MODES.has(capture.mode) ? [] : [issue('INVALID_EVIDENCE_MODE', requirement?.id, [...MODES], capture.mode)]),
    ...(liveTruth ? [] : [issue('FIXTURE_AS_LIVE', requirement?.id, 'observed live source without unresolved limits', capture)]),
    ...(journeyIds.length > 0 && journeyIds.every(id => typeof id === 'string' && id.length > 0) && new Set(journeyIds).size === journeyIds.length
      ? [] : [issue('INVALID_BROWSER_JOURNEYS', requirement?.id, 'unique journey receipts', capture.journeys)]),
    ...(!primary || typeof primary.navigatedUrl !== 'string' ? [issue('PRIMARY_NAVIGATION_URL_MISSING', requirement?.id, capture.url, primary?.navigatedUrl)]
      : sameUrl(capture.url, primary.navigatedUrl) ? [] : [issue('PRIMARY_NAVIGATION_URL_MISMATCH', requirement?.id, capture.url, primary.navigatedUrl)]),
    ...(new Set(paths).size === paths.length ? [] : [issue('DUPLICATE_ARTIFACT_PATH', requirement?.id, 'unique artifact paths', paths)]),
    ...artifacts.flatMap((row, index) => isObject(row) && safePath(row.path) && HASH.test(row.sha256 ?? '') && typeof row.kind === 'string'
      ? [] : [issue(!safePath(row?.path) ? 'UNSAFE_ARTIFACT_PATH' : 'INVALID_ARTIFACT_ROW', requirement?.id, `valid artifacts.${index}`, row)]),
  ]
  const limited = acceptedLimitation !== undefined
  if (issues.length > 0 && !limited) return { valid: false, issues, receipt: null }
  const receipt = {
    evidenceId: requirement.id, requirementIds: [...(requirement.requirementIds ?? [])],
    mode: capture.mode, sourceMode: capture.mode, testIds: journeyIds,
    observations: (capture.observations ?? []).map(row => ({ ...row })),
    artifacts: artifacts.map(row => ({ ...row })), bindings: { ...bindings },
    ...(limited ? { technicalStatus: issues.length > 0 ? 'live-unavailable' : 'passed',
      rawCapture: structuredClone(capture), rawIssues: issues.map(row => ({ ...row })),
      acceptedLimitation: structuredClone(acceptedLimitation) } : {}),
  }
  return { valid: issues.length === 0, issues: [], receipt }
}
