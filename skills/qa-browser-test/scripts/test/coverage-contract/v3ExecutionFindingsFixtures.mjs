import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { executionFixture, json } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { buildV3Manifest } from '../../lib/coverage-contract/executionContractV3.mjs'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'

export const UNIT = 'campaign_00000001:master'
export function findingsFixture(campaignChanges = []) {
  const fixture = executionFixture('v3', { campaignCount: Math.max(1, campaignChanges.length) })
  const campaigns = fixture.manifest.campaigns.map((campaign, index) => ({ ...campaign,
    scenario_titles: ['Save Revenue Overview in the Finance Shared Reports folder'],
    checks: campaign.checks.map((check) => ({ ...check,
      action: 'Click Save in the Revenue Overview report toolbar', oracle: 'Revenue Overview is saved' })),
    ...campaignChanges[index] }))
  const manifest = buildV3Manifest({ ...fixture.manifest, coverage_contract_version: undefined, campaigns })
  const task = { ...fixture.state.task, scenarios: projectV3Scenarios(manifest) }
  json(join(fixture.runDir, 'coverage_execution_manifest.json'), manifest)
  json(fixture.state.taskPath, task)
  return { ...fixture, manifest, state: { ...fixture.state, task } }
}
export function capture(fixture, update = {}) {
  const payload = join(fixture.runDir, 'capture.json')
  json(payload, { category: 'issue', record_id: 'revenue-save-timeout', observation_id: 'save-timeout',
    title: 'Revenue Overview Save displayed Document model load timeout',
    context: { run_id: fixture.state.run.run_id, unit_id: UNIT, check_id: 'check_00000001', mode: 'v3', attempt: 1,
      environment: 'QA Finance', project: 'Finance Analytics', build: '11.5.020',
      url: 'https://synthetic.invalid/MicroStrategyLibrary/#/report/revenue?token=secret-fixture',
      username: 'qa-revenue-author', role: 'Report Author' },
    affected_cases: [{ id: UNIT, name: 'Save Revenue Overview in the Finance Shared Reports folder' }],
    object_names: ['Revenue Overview', 'Finance Shared Reports', 'Revenue by Region'],
    prerequisites: ['Revenue Overview exists in Finance Shared Reports and the author can edit it.'],
    steps: ['Open Finance Shared Reports', 'Open Revenue Overview', 'Select Revenue by Region', 'Click Save'],
    expected: 'Revenue Overview saves without an error.', actual: 'Document model load timeout appeared.',
    current_state: 'Revenue by Region remains selected and the timeout dialog is open.',
    next_action: 'Click OK in Document model load timeout, then click Save once.',
    reset: 'Restore the Revenue by Region filter after the trial.', disposition: 'Unreproduced after one observed failure.',
    trials: 'One failed Save attempt.', controls: 'Only the selected filter changed.',
    limitations: 'The timeout cause is unknown.', observation: 'Save displayed Document model load timeout.', ...update })
  return spawnSync(process.execPath, ['skills/qa-browser-test/scripts/executionFinding.mjs', 'capture', fixture.runDir,
    '--from-file', payload], { encoding: 'utf8', timeout: 10000 })
}
export function oldResult(fixture, id, result) {
  const dir = join(fixture.runDir, 'scenarios', id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result))
}
export async function concurrentObservations(fixture) {
  const execute = promisify(execFile)
  return Promise.all([1, 2, 3].map((trial) => {
    const payload = join(fixture.runDir, `trial-${trial}.json`)
    json(payload, { category: 'issue', record_id: 'revenue-save-timeout', observation_id: `concurrent-${trial}`,
      context: { unit_id: UNIT, mode: 'v3', attempt: 2 },
      observation: `Independent Save trial ${trial} observed the timeout.`,
      next_action: 'Dismiss Document model load timeout using OK before another Save attempt.' })
    return execute(process.execPath, ['skills/qa-browser-test/scripts/executionFinding.mjs', 'capture', fixture.runDir,
      '--from-file', payload], { timeout: 10000 })
  }))
}
export function retainFindingEvidence(fixture, label) {
  const root = process.env.QA_QBT_V3_FINDINGS_EVIDENCE_ROOT
  if (!root) return
  const target = join(root, label)
  mkdirSync(target, { recursive: true })
  cpSync(join(fixture.runDir, 'execution-findings'), join(target, 'execution-findings'), { recursive: true })
}
