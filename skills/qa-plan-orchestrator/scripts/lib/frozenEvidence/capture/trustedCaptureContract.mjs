import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCampaignCapturePreparation } from '../campaignCapture.mjs'
import { isDesignEvidencePolicy } from '../designEvidencePolicy.mjs'

const execFile = promisify(execFileCallback)
const COMMIT = /^[0-9a-f]{40}$/
const SAFE_CAMPAIGN_ID = /^[a-z0-9][a-z0-9-]*$/
const JIRA_KEY = /^[A-Z][A-Z0-9]+-\d+$/
const SAFE_LANE = /^[a-z0-9][a-z0-9_-]*$/
export const captureWorkerRepositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../..')

const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: trusted capture contract ${message}`) }
const completeCoordinates = value => {
  const cases = value?.cases
  const lanes = Object.keys(value?.lanes ?? {})
  return value?.schema_version === 1
    && Array.isArray(cases) && cases.length > 0 && new Set(cases).size === cases.length && cases.every(caseId => JIRA_KEY.test(caseId))
    && lanes.length > 0 && lanes.every(lane => SAFE_LANE.test(lane) && Number.isInteger(value.lanes[lane]?.trials_required) && value.lanes[lane].trials_required > 0 && isDesignEvidencePolicy(value.lanes[lane]?.design_evidence))
    && cases.every(caseId => value.design_sources?.[caseId] && value.capture_contracts?.[caseId])
}

const readPinnedFile = async ({ repoRoot, qpoCommit, path }) => {
  try {
    const { stdout } = await execFile('git', ['-C', repoRoot, 'show', `${qpoCommit}:${path}`], { encoding: 'utf8' })
    return stdout
  } catch { fail(`cannot read ${path} at the pinned QPO commit`) }
}

const readHeadCommit = async repoRoot => {
  try {
    const { stdout } = await execFile('git', ['-C', repoRoot, 'rev-parse', '--verify', 'HEAD^{commit}'], { encoding: 'utf8' })
    return stdout.trim()
  } catch { fail('cannot resolve the worker repository HEAD commit') }
}

const normalizePinnedConfig = ({ bytes, outputRoot, qpoCommit, campaignId }) => {
  let value
  try { value = JSON.parse(bytes) } catch { fail('is not valid JSON at the pinned QPO commit') }
  if (value?.campaign_id !== campaignId || !completeCoordinates(value)) fail('does not contain complete configured campaign coordinates')
  const lanes = Object.keys(value.lanes)
  return Object.freeze({
    id: value.campaign_id,
    cases: [...value.cases],
    lanes,
    laneContracts: structuredClone(value.lanes),
    designSources: structuredClone(value.design_sources),
    captureContracts: structuredClone(value.capture_contracts),
    qpoCommit,
    outputRoot,
  })
}

// Git object identity is the independent boundary: the child may rewrite its relay
// directory, but it cannot make a known commit hash yield different campaign bytes.
export const readTrustedCapturePreparation = async ({ outputRoot, qpoCommit, campaignId = 'golden-backtest-v1', manifestPath, repoRoot = captureWorkerRepositoryRoot }) => {
  if (!COMMIT.test(qpoCommit ?? '')) fail('requires a valid pinned QPO commit')
  if (await readHeadCommit(repoRoot) !== qpoCommit) fail('must equal the worker repository HEAD commit')
  if (!SAFE_CAMPAIGN_ID.test(campaignId ?? '')) fail('campaign id is unsupported')
  const path = `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/${campaignId}/campaign.json`
  const bytes = await readPinnedFile({ repoRoot, qpoCommit, path })
  const config = normalizePinnedConfig({ bytes, outputRoot, qpoCommit, campaignId })
  return buildCampaignCapturePreparation({ config, outputRoot, ...(manifestPath ? { manifestPath } : {}) })
}
