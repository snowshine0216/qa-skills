import { execFile } from 'node:child_process'
import { readFile, realpath } from 'node:fs/promises'
import { promisify } from 'node:util'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readCampaignConfig, supportedCampaignId } from '../../lib/campaign/campaignConfig.mjs'

const exec = promisify(execFile)
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../../')
const identityFlags = ['campaign', 'case', 'lane', 'trial', 'attempt']
const fail = message => { throw new Error(`VERIFIER_CLI: ${message}`) }

export const isContained = (root, path) => {
  const child = relative(root, path)
  return child.length > 0 && !child.startsWith('..') && !child.startsWith('/')
}
export const sameIdentity = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])

const flagsFrom = (argv, booleanFlags) => argv.reduce((out, token, index, all) => {
  if (!token.startsWith('--')) return out
  const key = token.slice(2)
  if (![...identityFlags, ...booleanFlags].includes(key) || out[key] !== undefined) fail(`invalid flag --${key}`)
  if (booleanFlags.includes(key)) return { ...out, [key]: true }
  const value = all[index + 1]
  if (!value || value.startsWith('--')) fail(`--${key} requires a value`)
  return { ...out, [key]: value }
}, {})

export const parseVerifierArgs = (argv, { booleanFlags = [] } = {}) => {
  const flags = flagsFrom(argv, booleanFlags)
  if (identityFlags.some(key => !flags[key])) fail('explicit --campaign --case --lane --trial --attempt are required')
  supportedCampaignId(flags.campaign)
  if (!/^\d+$/.test(flags.trial) || !/^\d+$/.test(flags.attempt) || Number(flags.trial) < 1 || Number(flags.attempt) < 1) fail('trial and attempt must be positive integers')
  return Object.freeze({ campaign: flags.campaign, case_id: flags.case, lane: flags.lane, trial: Number(flags.trial), attempt: Number(flags.attempt), ...Object.fromEntries(booleanFlags.map(key => [key, Boolean(flags[key])])) })
}

const productionPrimaryRoot = async () => {
  const { stdout } = await exec('git', ['-C', repositoryRoot, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { timeout: 4_000 })
  return dirname(resolve(stdout.trim()))
}

const testPaths = async env => {
  const requested = Boolean(env.PLAN_QUALITY_VERIFIER_TEST_ROOT || env.PLAN_QUALITY_VERIFIER_TEST_CONFIG)
  if (!requested) return null
  if (env.NODE_ENV !== 'test' || !env.PLAN_QUALITY_VERIFIER_TEST_ROOT || !env.PLAN_QUALITY_VERIFIER_TEST_CONFIG) fail('complete verifier test seam requires NODE_ENV=test')
  const root = await realpath(resolve(env.PLAN_QUALITY_VERIFIER_TEST_ROOT))
  const configPath = await realpath(resolve(env.PLAN_QUALITY_VERIFIER_TEST_CONFIG))
  if (!isContained(root, configPath)) fail('verifier test config must be contained by its test root')
  return Object.freeze({ root, configPath })
}

export const loadVerifierContext = async (identity, env = process.env) => {
  supportedCampaignId(identity?.campaign)
  const injected = await testPaths(env)
  const root = injected?.root ?? await productionPrimaryRoot()
  const configPath = injected?.configPath ?? join(repositoryRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns', identity.campaign, 'campaign.json')
  const config = await readCampaignConfig({ readFile }, configPath)
  if (config.id !== identity.campaign) fail('campaign config identity mismatch')
  return Object.freeze({ root, config })
}

export const resolveCampaignRoot = async ({ root, campaign }) => {
  supportedCampaignId(campaign)
  const output = await realpath(join(root, 'output', 'plan-quality', campaign)).catch(() => fail('campaign root is missing'))
  if (!isContained(root, output)) fail('campaign root escapes the primary root')
  return output
}
