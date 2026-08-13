#!/usr/bin/env node
import { readdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { campaignPaths } from '../lib/campaign/campaignPaths.mjs'
import { isContained, loadVerifierContext, parseVerifierArgs, resolveCampaignRoot, sameIdentity } from './lib/verifierCli.mjs'

const fail = message => { throw new Error(`CANARY_ONLY: ${message}`) }
const walkAttempts = async root => (await Promise.all((await readdir(root, { withFileTypes: true }).catch(() => [])).map(async entry => {
  const path = join(root, entry.name); if (entry.isSymbolicLink()) fail(`symlink is forbidden: ${path}`)
  if (entry.isDirectory()) return /^attempt-\d+$/.test(entry.name) ? [path] : walkAttempts(path)
  return []
}))).flat()

const resolveAllowedAttempts = async ({ campaignRoot, identity, historicalCanaries, trialsRoot }) => {
  const expectedReal = await realpath(campaignPaths(campaignRoot, identity).trial).catch(() => fail('configured canary attempt is missing'))
  if (!isContained(trialsRoot, expectedReal)) fail('a measured or replacement attempt exists')
  const historical = await Promise.all((historicalCanaries ?? []).map(row => realpath(campaignPaths(campaignRoot, row).trial).catch(() => null)))
  return Object.freeze({ expectedReal, allowed: new Set([expectedReal, ...historical.filter(path => path && isContained(trialsRoot, path))]) })
}

const assertOnlyAllowedAttempts = async ({ attempts, allowed, trialsRoot }) => {
  const actuals = await Promise.all(attempts.map(path => realpath(path)))
  if (actuals.some(actual => !allowed.has(actual) || !isContained(trialsRoot, actual))) fail('a measured or replacement attempt exists')
}

export async function verifyCanaryOnly({ identity, root, config }) {
  const canary = config.canaries.filter(row => sameIdentity({ campaign: config.id, ...row }, identity))
  if (config.canaries.length !== 1 || canary.length !== 1) fail('identity must be the campaign\'s only configured canary')
  const campaignRoot = await resolveCampaignRoot({ root, campaign: config.id }); const trials = join(campaignRoot, 'trials')
  const resolvedTrials = await realpath(trials).catch(() => fail('campaign trials directory is missing'))
  if (!isContained(campaignRoot, resolvedTrials)) fail('trials directory escapes campaign root')
  const { expectedReal, allowed } = await resolveAllowedAttempts({
    campaignRoot, identity, historicalCanaries: config.historicalCanaries, trialsRoot: resolvedTrials,
  })
  await assertOnlyAllowedAttempts({ attempts: await walkAttempts(resolvedTrials), allowed, trialsRoot: resolvedTrials })
  return Object.freeze({ ok: true, attempt: expectedReal })
}
async function main(argv) {
  const identity = parseVerifierArgs(argv); const { root, config } = await loadVerifierContext(identity)
  await verifyCanaryOnly({ identity, root, config }); process.stdout.write('CANARY_ONLY_VALID\n')
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exit(1) })
