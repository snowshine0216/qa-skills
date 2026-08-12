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

export async function verifyCanaryOnly({ identity, root, config }) {
  const canary = config.canaries.filter(row => sameIdentity({ campaign: config.id, ...row }, identity))
  if (config.canaries.length !== 1 || canary.length !== 1) fail('identity must be the campaign\'s only configured canary')
  const campaignRoot = await resolveCampaignRoot({ root, campaign: config.id }); const trials = join(campaignRoot, 'trials')
  const resolvedTrials = await realpath(trials).catch(() => fail('campaign trials directory is missing'))
  if (!isContained(campaignRoot, resolvedTrials)) fail('trials directory escapes campaign root')
  const expected = join(campaignPaths(campaignRoot, identity).trial)
  const attempts = await walkAttempts(resolvedTrials)
  if (attempts.length !== 1) fail(`expected exactly one attempt directory, found ${attempts.length}`)
  const actual = await realpath(attempts[0]); const expectedReal = await realpath(expected).catch(() => fail('configured canary attempt is missing'))
  if (actual !== expectedReal || !isContained(resolvedTrials, actual)) fail('a measured or replacement attempt exists')
  return Object.freeze({ ok: true, attempt: actual })
}
async function main(argv) {
  const identity = parseVerifierArgs(argv); const { root, config } = await loadVerifierContext(identity)
  await verifyCanaryOnly({ identity, root, config }); process.stdout.write('CANARY_ONLY_VALID\n')
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exit(1) })
