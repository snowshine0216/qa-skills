import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCampaignCapturePreparation } from '../campaignCapture.mjs'

const execFile = promisify(execFileCallback)
const COMMIT = /^[0-9a-f]{40}$/
const CAMPAIGN_COORDINATES = Object.freeze({
  'golden-backtest-v1': Object.freeze({ cases: Object.freeze(['BCVE-6124', 'BCFR-4963', 'BCED-5432']), lanes: Object.freeze(['cutoff_clean', 'design_shadow']) }),
  'golden-backtest-v2': Object.freeze({ cases: Object.freeze(['BCVE-6124']), lanes: Object.freeze(['canonical']) }),
})
export const captureWorkerRepositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../..')

const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: trusted capture contract ${message}`) }
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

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
  const approved = CAMPAIGN_COORDINATES[campaignId]
  if (!approved || value?.schema_version !== 1 || value?.campaign_id !== campaignId || !same(value.cases, approved.cases) || !same(Object.keys(value.lanes ?? {}), approved.lanes)) fail('does not contain the approved campaign coordinates')
  if (!value.design_sources || !value.capture_contracts || approved.lanes.some(lane => !value.lanes[lane])) fail('does not contain the complete source contract set')
  if (campaignId === 'golden-backtest-v2' && value.lanes.canonical?.design_evidence !== 'required') fail('does not require canonical design evidence')
  return Object.freeze({
    id: value.campaign_id,
    cases: [...value.cases],
    lanes: [...approved.lanes],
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
  if (!CAMPAIGN_COORDINATES[campaignId]) fail('campaign id is unsupported')
  const path = `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/${campaignId}/campaign.json`
  const bytes = await readPinnedFile({ repoRoot, qpoCommit, path })
  const config = normalizePinnedConfig({ bytes, outputRoot, qpoCommit, campaignId })
  return buildCampaignCapturePreparation({ config, outputRoot, ...(manifestPath ? { manifestPath } : {}) })
}
