import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

export const fixturePath = fileURLToPath(new URL('../fixtures/campaign/golden-backtest-v1.json', import.meta.url))
export const fixtureDir = dirname(fixturePath)
export const repoRoot = fileURLToPath(new URL('../../../../../../', import.meta.url))
export const executable = 'skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs'
export const productionFixtureExecutable = 'skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign/productionFixtureCli.mjs'
export const identity = { case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
export const config = { id: 'golden-backtest-v1' }
export const invoke = (env, argv) => spawnSync(process.execPath, [executable, ...argv], { cwd: repoRoot, env: { ...process.env, ...env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
export const invokeProductionFixture = (env, argv) => spawnSync(process.execPath, [productionFixtureExecutable, ...argv], { cwd: repoRoot, env: { ...process.env, ...env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
export const command = (verb, trial) => [verb, '--campaign', config.id, '--case', identity.case_id, '--lane', identity.lane, '--trial', String(trial), '--attempt', '1']
