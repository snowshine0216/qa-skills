import { isDesignEvidencePolicy } from '../../../../scripts/lib/frozenEvidence/designEvidencePolicy.mjs'

const MUTABLE_CASE_KEYS = new Set(['generation', 'semantic_judges', 'evaluation', 'trials', 'status'])
const SAFE_CAMPAIGN_ID = /^[a-z0-9][a-z0-9-]*$/
const JIRA_KEY = /^[A-Z][A-Z0-9]+-\d+$/
const SAFE_LANE = /^[a-z0-9][a-z0-9_-]*$/
const failure = message => { throw new Error(`CAMPAIGN_CONFIG: ${message}`) }
const isObject = value => value && typeof value === 'object' && !Array.isArray(value)
const deepFreeze = value => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}
const unique = values => new Set(values).size === values.length
const coordinateKey = coordinate => [coordinate.case_id, coordinate.lane, coordinate.trial, coordinate.attempt].join('\0')

const normalizeCanaries = ({ canaries = [], cases, lanes, laneTrialCount, listName = 'canaries', itemName = 'canary' }) => {
  if (!Array.isArray(canaries)) failure(`campaign ${listName} must be an array`)
  const normalized = canaries.map(coordinate => {
    const valid = isObject(coordinate) && cases.includes(coordinate.case_id) && lanes.includes(coordinate.lane)
      && Number.isInteger(coordinate.trial) && coordinate.trial > 0 && coordinate.trial <= laneTrialCount(coordinate.lane)
      && Number.isInteger(coordinate.attempt) && coordinate.attempt > 0
    if (!valid) failure(`campaign ${itemName} coordinate is invalid`)
    return { case_id: coordinate.case_id, lane: coordinate.lane, trial: coordinate.trial, attempt: coordinate.attempt }
  })
  if (!unique(normalized.map(coordinateKey))) failure(`campaign ${itemName} coordinates must be unique`)
  return normalized
}

const assertDisjointCanaries = (canaries, historicalCanaries) => {
  const keys = new Set(canaries.map(coordinateKey))
  if (historicalCanaries.some(row => keys.has(coordinateKey(row)))) failure('campaign historical_canaries overlap canaries')
}

export const validateCasesManifest = manifest => {
  if (!Array.isArray(manifest?.cases) || manifest.cases.length === 0) failure('cases manifest must contain at least one case')
  const ids = manifest.cases.map(record => {
    if (!isObject(record) || !JIRA_KEY.test(record.case_id ?? '')) failure('case_id must be a Jira key')
    if (Object.keys(record).some(key => MUTABLE_CASE_KEYS.has(key))) failure('cases manifest cannot contain mutable trial or judge state')
    return record.case_id
  })
  if (!unique(ids)) failure('case IDs must be unique')
  return Object.freeze([...ids])
}

const normalize = config => {
  const cases = config?.cases
  const lanes = Object.keys(config?.lanes ?? {})
  supportedCampaignId(config?.campaign_id)
  if (!Array.isArray(cases) || cases.length === 0 || cases.some(caseId => !JIRA_KEY.test(caseId)) || !unique(cases)) failure('invalid campaign cases')
  if (lanes.length === 0 || lanes.some(lane => !SAFE_LANE.test(lane))) failure('invalid campaign lanes')
  if (!config.output_root || !config.answer_sets || !config.model_policy || !Array.isArray(config.stop_gates)) failure('campaign contract is incomplete')
  const laneTrialCount = lane => {
    const count = config.lanes[lane]?.trials_required
    if (!Number.isInteger(count) || count < 1) failure(`invalid trials_required for ${lane}`)
    if (!isDesignEvidencePolicy(config.lanes[lane]?.design_evidence)) failure(`invalid design_evidence for ${lane}`)
    return count
  }
  const laneMaxTrialCount = lane => laneTrialCount(lane)
  lanes.forEach(laneTrialCount)
  const canaries = normalizeCanaries({ canaries: config.canaries, cases, lanes, laneTrialCount })
  const historicalCanaries = normalizeCanaries({
    canaries: config.historical_canaries, cases, lanes, laneTrialCount, listName: 'historical_canaries', itemName: 'historical canary',
  })
  assertDisjointCanaries(canaries, historicalCanaries)
  return deepFreeze({ id: config.campaign_id, outputRoot: config.output_root, cases: [...cases], lanes, canaries, historicalCanaries, laneContracts: { ...config.lanes }, designSources: { ...(config.design_sources ?? {}) }, captureContracts: { ...(config.capture_contracts ?? {}) }, answerSets: { ...config.answer_sets }, modelPolicy: { ...config.model_policy }, stopGates: [...config.stop_gates], laneTrialCount, laneMaxTrialCount })
}

export const readCampaignConfig = async ({ readFile }, path, casesPath) => {
  const config = normalize(JSON.parse(await readFile(path, 'utf8')))
  if (!casesPath) return config
  const manifestCases = validateCasesManifest(JSON.parse(await readFile(casesPath, 'utf8')))
  if (!config.cases.every(caseId => manifestCases.includes(caseId))) failure('campaign case manifest does not contain the configured cohort')
  return config
}

export const supportedCampaignId = campaignId => {
  if (!SAFE_CAMPAIGN_ID.test(campaignId ?? '')) failure('unsupported campaign id')
  return campaignId
}
