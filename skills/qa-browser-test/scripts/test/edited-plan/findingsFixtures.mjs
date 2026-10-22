import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

export const id = 'scenario-report-reopen'
export const check = 'Quarterly Revenue Copy retains the Revenue Band group after reopening.'
export const shardBody = (setup = 'Open the Quarterly Revenue Copy report.') => `### ${id} — Reopen Quarterly Revenue Copy
**Setup:**
1. [ ] ${setup}
**Checks:**
- [ ] ${check}
**Notes:** Reopen the saved report.
`
export function writeShard(runDir, shard = 'library-01.md', body = shardBody()) {
  const path = join(runDir, 'test_progress', 'shards', shard)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, body)
}
export function seedFrom(prepared) {
  const blocks = [...prepared.request.dispatch.args.task.matchAll(/```json\n([\s\S]*?)\n```/g)]
  return blocks.map((row) => JSON.parse(row[1])).find((row) => row.category === 'issue')
}
export function observation(seed, extra = {}) {
  return { ...seed, title: 'Quarterly Revenue Copy could not reopen after the editor detached',
    context: { ...seed.context, url: 'https://qa.example/Library/app?token=hidden#/reports/revenue',
      username: 'qa-revenue-author', role: 'Report Author', environment: 'QA East',
      project: 'Revenue Analytics', build: '2026.10.22', object_state: 'Quarterly Revenue Copy is saved; editor tab is detached.' },
    object_names: ['Quarterly Revenue Copy', 'Revenue Band'],
    prerequisites: ['Sign in to QA East as a Report Author with access to Revenue Analytics.',
      'Quarterly Revenue Copy exists in My Reports and contains the saved Revenue Band group.'],
    steps: ['Click File > Save in Quarterly Revenue Copy.', 'Click File > Close.',
      'Double-click Quarterly Revenue Copy in My Reports.'],
    expected: 'Quarterly Revenue Copy opens with the Revenue Band group.',
    actual: 'The tool returned “Page target closed”; the report has not reopened.',
    current_state: 'My Reports remains open; Quarterly Revenue Copy is saved and its editor is detached.',
    next_action: 'Select the existing My Reports tab, then double-click Quarterly Revenue Copy.',
    reset: 'Close Quarterly Revenue Copy without saving after verifying Revenue Band.',
    disposition: 'Execution interrupted by a controlled automation failure; no product defect established.',
    trials: 'One observed reopen attempt; one controlled tool failure.',
    controls: 'The same saved report was visible in My Reports immediately before reopening.',
    limitations: 'Browser observation is simulated at the tool boundary; no actual application reproduction claimed.',
    observation: 'The editor detached before reopening Quarterly Revenue Copy.', ...extra }
}
export function captureFromPrompt(prepared, finding, env = process.env) {
  const task = prepared.request.dispatch.args.task
  const command = task.split('\n').find((line) => /^node .* capture /.test(line))
  const path = command?.match(/--from-file '([^']+)'/)?.[1]
  if (!path) throw new Error('Missing public capture command in edited-plan dispatch')
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, JSON.stringify(finding))
  const result = spawnSync('bash', ['-c', command], { encoding: 'utf8', timeout: 20000, env })
  if (result.status !== 0) throw new Error(result.stderr)
  return JSON.parse(result.stdout)
}
export function passingResult(prepared) {
  writeFileSync(prepared.request.dispatch.args.output_file, JSON.stringify({
    scenario_id: id, execution_mode: 'edited_plan', status: 'pass', verification: [{
      step: check, expected: check, observed: 'Revenue Band remains in Quarterly Revenue Copy after reopening.',
      status: 'pass', evidence: ['Revenue Band is visible in the saved report.'], screenshots: [],
    }],
  }))
}
export const prepareCli = resolve(import.meta.dirname, '../../runEditedPlan.mjs')
