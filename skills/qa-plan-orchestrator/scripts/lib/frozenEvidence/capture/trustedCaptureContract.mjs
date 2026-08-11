import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCampaignCapturePreparation } from '../campaignCapture.mjs'

const execFile = promisify(execFileCallback)
const COMMIT = /^[0-9a-f]{40}$/
const CAMPAIGN_PATH = 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json'
const CASES = Object.freeze(['BCVE-6124', 'BCFR-4963', 'BCED-5432'])
const LANES = Object.freeze(['cutoff_clean', 'design_shadow'])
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

const normalizePinnedConfig = ({ bytes, outputRoot, qpoCommit }) => {
  let value
  try { value = JSON.parse(bytes) } catch { fail('is not valid JSON at the pinned QPO commit') }
  if (value?.schema_version !== 1 || typeof value?.campaign_id !== 'string' || !same(value.cases, CASES) || !same(Object.keys(value.lanes ?? {}), LANES)) fail('does not contain the approved campaign coordinates')
  if (!value.lanes.cutoff_clean || !value.lanes.design_shadow || !value.design_sources || !value.capture_contracts) fail('does not contain the complete source contract set')
  return Object.freeze({
    id: value.campaign_id,
    cases: [...value.cases],
    lanes: [...LANES],
    laneContracts: structuredClone(value.lanes),
    designSources: structuredClone(value.design_sources),
    captureContracts: structuredClone(value.capture_contracts),
    qpoCommit,
    outputRoot,
  })
}

// Git object identity is the independent boundary: the child may rewrite its relay
// directory, but it cannot make a known commit hash yield different campaign bytes.
export const readTrustedCapturePreparation = async ({ outputRoot, qpoCommit, manifestPath, repoRoot = captureWorkerRepositoryRoot }) => {
  if (!COMMIT.test(qpoCommit ?? '')) fail('requires a valid pinned QPO commit')
  if (await readHeadCommit(repoRoot) !== qpoCommit) fail('must equal the worker repository HEAD commit')
  const bytes = await readPinnedFile({ repoRoot, qpoCommit, path: CAMPAIGN_PATH })
  const config = normalizePinnedConfig({ bytes, outputRoot, qpoCommit })
  return buildCampaignCapturePreparation({ config, outputRoot, ...(manifestPath ? { manifestPath } : {}) })
}
