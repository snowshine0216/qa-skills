const MUTABLE_CASE_KEYS = new Set(['generation', 'semantic_judges', 'evaluation', 'trials', 'status'])
const APPROVED_CASES = Object.freeze(['BCVE-6124', 'BCFR-4963', 'BCED-5432'])
const CAMPAIGN_COORDINATES = Object.freeze({
  'golden-backtest-v1': Object.freeze({ cases: APPROVED_CASES, lanes: Object.freeze(['cutoff_clean', 'design_shadow']) }),
  'golden-backtest-v2': Object.freeze({ cases: Object.freeze(['BCVE-6124']), lanes: Object.freeze(['canonical']) }),
})
const failure = message => { throw new Error(`CAMPAIGN_CONFIG: ${message}`) }
const isObject = value => value && typeof value === 'object' && !Array.isArray(value)
const deepFreeze = value => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}
const sameValues = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected)

export const validateCasesManifest = manifest => {
  if (!Array.isArray(manifest?.cases) || manifest.cases.length !== 3) failure('cases manifest must contain exactly three cases')
  const ids = manifest.cases.map(record => {
    if (!isObject(record) || typeof record.case_id !== 'string') failure('case_id is required')
    if (Object.keys(record).some(key => MUTABLE_CASE_KEYS.has(key))) failure('cases manifest cannot contain mutable trial or judge state')
    return record.case_id
  })
  if (!sameValues(ids, APPROVED_CASES)) failure('case IDs must be the approved cohort in order')
  return Object.freeze([...ids])
}

const normalize = config => {
  const cases = config?.cases
  const lanes = Object.keys(config?.lanes ?? {})
  const approved = CAMPAIGN_COORDINATES[config?.campaign_id]
  if (!approved || !sameValues(cases, approved.cases) || !sameValues(lanes, approved.lanes)) failure('invalid campaign contract')
  if (!config.output_root || !config.answer_sets || !config.model_policy || !Array.isArray(config.stop_gates)) failure('campaign contract is incomplete')
  if (config.campaign_id === 'golden-backtest-v2' && config.lanes.canonical?.design_evidence !== 'required') failure('canonical design evidence must be required')
  const laneTrialCount = lane => {
    const count = config.lanes[lane]?.trials_required
    if (!Number.isInteger(count) || count < 1) failure(`invalid trials_required for ${lane}`)
    return count
  }
  const laneMaxTrialCount = lane => laneTrialCount(lane) + (config.lanes[lane]?.additional_trials_on_delta ?? 0)
  lanes.forEach(laneTrialCount)
  return deepFreeze({ id: config.campaign_id, outputRoot: config.output_root, cases: [...cases], lanes, laneContracts: { ...config.lanes }, designSources: { ...(config.design_sources ?? {}) }, captureContracts: { ...(config.capture_contracts ?? {}) }, answerSets: { ...config.answer_sets }, modelPolicy: { ...config.model_policy }, stopGates: [...config.stop_gates], laneTrialCount, laneMaxTrialCount })
}

export const readCampaignConfig = async ({ readFile }, path, casesPath) => {
  const config = normalize(JSON.parse(await readFile(path, 'utf8')))
  if (!casesPath) return config
  const manifestCases = validateCasesManifest(JSON.parse(await readFile(casesPath, 'utf8')))
  if (!config.cases.every(caseId => manifestCases.includes(caseId))) failure('campaign case manifest does not contain the configured cohort')
  return config
}

export const supportedCampaignId = campaignId => {
  if (!CAMPAIGN_COORDINATES[campaignId]) failure('unsupported campaign id')
  return campaignId
}
