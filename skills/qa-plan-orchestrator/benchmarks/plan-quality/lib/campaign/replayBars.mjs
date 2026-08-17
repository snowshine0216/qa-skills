import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const fail = message => { throw new Error(`CAMPAIGN_REPORT: ${message}`) }
const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const finite = value => typeof value === 'number' && Number.isFinite(value)
const CASE_NUMBERS = Object.freeze(['golden_recall_floor', 'unsupported_rate_cap', 'calls_max', 'tokens_max'])

export const defaultCampaignsRoot = () => join(dirname(fileURLToPath(import.meta.url)), '../../campaigns')

const assertCase = row => {
  if (!isObject(row) || typeof row.case_id !== 'string' || row.case_id.length === 0) fail('bars.json is invalid')
  if (CASE_NUMBERS.some(key => !finite(row[key]))) fail('bars.json is invalid')
  return Object.freeze({ ...row })
}

export const validateBars = value => {
  if (!isObject(value) || value.schema_version !== 1) fail('bars.json is invalid')
  if (typeof value.campaign_id !== 'string' || value.campaign_id.length === 0) fail('bars.json is invalid')
  if (typeof value.baseline_campaign !== 'string' || value.baseline_campaign.length === 0) fail('bars.json is invalid')
  if (value.contamination_max !== 0) fail('bars.json is invalid')
  if (!Array.isArray(value.cases) || value.cases.length === 0) fail('bars.json is invalid')
  return Object.freeze({ ...value, cases: Object.freeze(value.cases.map(assertCase)) })
}

export const readBars = async ({ campaignId, campaignsRoot = defaultCampaignsRoot() } = {}) => {
  if (typeof campaignId !== 'string' || campaignId.length === 0) return null
  let bytes
  try { bytes = await readFile(join(campaignsRoot, campaignId, 'bars.json'), 'utf8') }
  catch (error) { if (error?.code === 'ENOENT') return null; throw error }
  try { return validateBars(JSON.parse(bytes)) }
  catch (error) {
    if (String(error?.message ?? '').startsWith('CAMPAIGN_REPORT:')) throw error
    fail('bars.json is invalid')
  }
}

export const loadReplayBars = async ({ config, campaignsRoot, readBars: reader = readBars } = {}) => {
  const bars = await reader({ campaignId: config?.id, campaignsRoot })
  if (config?.modelPolicy?.generator === 'dynamic-template-v5' && !bars) {
    fail('bars.json is required when modelPolicy.generator is dynamic-template-v5')
  }
  return bars
}

export const readOptionalCampaignProjection = async (outputRoot, readProjection) => {
  try { return await readProjection(outputRoot) }
  catch (error) { if (error?.code === 'ENOENT') return Object.freeze({ attempts: {} }); throw error }
}

export const readCanonicalCostReports = async ({ outputRoot, attempts, readFile: read = readFile, parseCostRecord }) => {
  const rows = []
  for (const attempt of attempts.filter(item => item.score_eligible && item.canonical_status === 'canonical')) {
    const { case_id, lane, trial, attempt: number } = attempt.identity
    const path = join(outputRoot, 'trials', case_id, lane, `trial-${trial}`, `attempt-${number}`, 'generator', 'run_report.json')
    const parsed = await read(path, 'utf8').then(JSON.parse, error => { if (error?.code === 'ENOENT') return null; throw error })
    const record = parsed ? parseCostRecord(parsed, { trial }) : null
    if (record) rows.push(Object.freeze({ case_id, ...record }))
  }
  return Object.freeze(rows)
}
