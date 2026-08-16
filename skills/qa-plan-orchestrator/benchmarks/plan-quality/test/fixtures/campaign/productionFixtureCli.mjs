import { readFile, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCampaignArgs } from '../../../lib/campaign/cliArgs.mjs'
import { readCampaignConfig } from '../../../lib/campaign/campaignConfig.mjs'
import { createProductionRuntime } from '../../../lib/campaign/productionRuntime.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, '../../../../../../../')
const argv = process.argv.slice(2)
const config = await readCampaignConfig(
  { readFile },
  join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json'),
  join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/cases.json'),
)
const parsed = parseCampaignArgs(argv, config)
const requestedOutputRoot = process.env.PLAN_QUALITY_OUTPUT_ROOT
if (!requestedOutputRoot?.startsWith('/')) throw new Error('PRODUCTION_FIXTURE_CLI: absolute output root is required')
const outputRoot = await realpath(requestedOutputRoot)
const runtime = await createProductionRuntime({ config, parsed, outputRoot, repoRoot, allowLegacyFixtureForTests: true })
const result = await runtime.execute(argv)
for (const claim of result.relay_claims ?? []) if (claim?.state === 'claimed' && typeof claim.manifest_path === 'string') process.stdout.write(`SPAWN_MANIFEST: ${claim.manifest_path}\n`)
if (result.report?.markdown) process.stdout.write(`${result.report.markdown}\n`)
process.stdout.write(`${result.text}\n`)
