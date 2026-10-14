import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '../server.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../lib/canonical-json.mjs'

const FEATURE = 'LIVE-1'; const RUN = 'r1'; let server; let base; let runDir
const RAW_FEATURE = 'RAW-1'; const RAW_RUN = 'raw-1'; let rawRunDir
const screenshotDir = process.env.QBT_LIVE_SCREENSHOT_DIR ?? join(tmpdir(), 'qbt-live-browser-screenshots')
const liveCard = (page) => page.locator('#live-execution')
const expectFresh = async (page) => {
  await expect(liveCard(page)).not.toHaveClass(/is-stale/)
  await expect(liveCard(page).locator('.live-execution__signal')).toHaveText('fresh')
}
const expectStale = async (page) => {
  await expect(liveCard(page)).toHaveClass(/is-stale/)
  await expect(liveCard(page).locator('.live-execution__signal')).toHaveText('stale')
}
const rerenderStale = async (page, filter, screenshot) => {
  await page.getByRole('button', { name: filter }).click()
  await expectStale(page)
  await page.screenshot({ path: join(screenshotDir, screenshot), fullPage: true })
}
const snapshot = (root, dir = root) => Object.fromEntries(readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name)
  if (entry.isDirectory()) return Object.entries(snapshot(root, path))
  const bytes = readFileSync(path)
  return [[path.slice(root.length + 1), {
    digest: createHash('sha256').update(bytes).digest('hex'),
    mtime: statSync(path).mtimeMs,
  }]]
}))
const report = { report_schema_version: 1, generated_at: '2026-09-22T12:00:00.000Z', run: { skill: 'qa-browser-test', feature: FEATURE, run_id: RUN, status: 'in_progress', provenance: {}, flags: [] }, stages: [], units: [], artifacts: [], llm_calls: [], errors: { failed_stages: [], gate_failures: [], steps_by_path: [] }, metrics: {}, completeness: { verdict: 'partial', violations: [] }, trace_health: {} }
const rawSource = `Raw browser status
- Functional
    - Axis
        - Render data <P1>
            - Iterates: metric-data-type = Date
            - Applies to: Library-Dashboard / view
            - Requires fixture capabilities: column-axis
            - Open dashboard
                - Axis renders
`
const writeRawPointer = () => {
  const manifest = JSON.parse(readFileSync(join(rawRunDir, 'coverage_execution_manifest.json'), 'utf8'))
  const planDigest = sha256Bytes(rawSource); const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const evidence = Buffer.from('{"axis":"ready"}\n'); const evidenceDir = join(rawRunDir, 'context', 'policy-evidence')
  mkdirSync(evidenceDir, { recursive: true }); writeFileSync(join(evidenceDir, 'axis.json'), evidence)
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: RAW_RUN, mode: 'enforce', plan_digest: planDigest, manifest_digest: manifestDigest, budgets: {} }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', run_id: RAW_RUN, plan_digest: planDigest, manifest_digest: manifestDigest, bindings: [{ unit_id: 'scenario-01--Library-Dashboard--view', requires: [{ prerequisite_id: 'fixture-column-axis', source_capability: { token: 'column-axis', op: '=' }, scope: { environment_build: 'env@1', surface: 'Library-Dashboard', fixture_id: 'AXIS', fixture_revision: 'r1', access_scope: 'team' }, readiness_probe: { steps: ['Open dashboard'], oracle: { kind: 'browser_assertion', target: 'axis', expected: 'visible', fail_if: 'missing' }, source_evidence_refs: [{ path: 'axis.json', sha256: sha256Bytes(evidence) }], required_evidence: ['axis screenshot'], reset_recipe: ['Reload'] } }] }] }
  const prepared = join(rawRunDir, 'context', 'execution-policy-prepared'); mkdirSync(prepared, { recursive: true })
  const policyBytes = canonicalLeanJson(policy); const bindingsBytes = canonicalLeanJson(bindings)
  const policyPath = join(prepared, `policy-${sha256Bytes(policyBytes)}.json`); const bindingsPath = join(prepared, `bindings-${sha256Bytes(bindingsBytes)}.json`)
  writeFileSync(policyPath, policyBytes); writeFileSync(bindingsPath, bindingsBytes)
  writeFileSync(join(rawRunDir, 'context', 'execution_policy_commit.json'), JSON.stringify({ schema_version: 'qbt-execution-policy-commit/v1', status: 'committed', publication_source: 'operator', policy_digest: sha256Bytes(policyBytes), bindings_digest: sha256Bytes(bindingsBytes), policy_path: policyPath, bindings_path: bindingsPath }))
}
test.beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), 'qbt-live-browser-'))
  mkdirSync(screenshotDir, { recursive: true })
  runDir = join(root, 'output', 'qa-browser-test', FEATURE, 'runs', RUN)
  mkdirSync(join(runDir, 'control'), { recursive: true })
  writeFileSync(join(runDir, 'run_report.json'), JSON.stringify(report)); writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: RUN })); writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: RUN, status: 'in_progress', scenarios: [] }))
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ coverage_contract_version: 3, units: [{ unit_id: 'A' }, { unit_id: 'B' }] }))
  writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({ events: [{ unit_id: 'A', status: 'running' }] }))
  writeFileSync(join(runDir, 'evidence.json'), JSON.stringify({ fixture: 'unavailable' }))
  writeFileSync(join(runDir, 'control', 'events.jsonl'), JSON.stringify({ identity: 'b1', unit_id: 'A', observation_kind: 'prerequisite_failure', observed_at: new Date().toISOString(), evidence_refs: ['evidence.json'], blocker_candidate: { prerequisite_id: 'fixture-C', derived_hold_ids: ['B'] } }) + '\n')
  rawRunDir = join(root, 'output', 'qa-browser-test', RAW_FEATURE, 'runs', RAW_RUN)
  mkdirSync(join(rawRunDir, 'context'), { recursive: true })
  const rawReport = { ...report, run: { ...report.run, feature: RAW_FEATURE, run_id: RAW_RUN } }
  writeFileSync(join(rawRunDir, 'run_report.json'), JSON.stringify(rawReport)); writeFileSync(join(rawRunDir, 'run.json'), JSON.stringify({ run_id: RAW_RUN })); writeFileSync(join(rawRunDir, 'task.json'), JSON.stringify({ run_id: RAW_RUN, status: 'in_progress', scenarios: [{ id: 'scenario-01--Library-Dashboard--view' }, { id: 'scenario-01', requires: [] }] }))
  writeFileSync(join(rawRunDir, 'context', 'qa_plan_input.md'), rawSource)
  writeFileSync(join(rawRunDir, 'context', 'execution_policy_preparation.json'), JSON.stringify({ schema_version: 'qbt-execution-policy-preparation/v2', run_id: RAW_RUN, mode: 'enforce', status: 'preparing', source_plan_sha256: sha256Bytes(rawSource) }))
  writeFileSync(join(rawRunDir, 'coverage_execution_manifest.json'), JSON.stringify({ coverage_contract_version: 2, source_scenarios: [{ id: 'scenario-01' }], execution_units: [{ id: 'scenario-01--Library-Dashboard--view', source_scenario_id: 'scenario-01', surface: 'Library-Dashboard', kind: 'browser' }] }))
  server = startServer({ mainRoot: root, port: 0, floor: null }); await new Promise((resolve) => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`
})
test('shows unresolved raw authority and clears only after exact typed adoption', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}/#qa-browser-test/${RAW_FEATURE}/${RAW_RUN}`)
  await expect(liveCard(page)).toContainText('bindings unresolved')
  await expect(liveCard(page)).toContainText('column-axis =')
  await expect(liveCard(page)).toContainText('scenario-01--Library-Dashboard--view')
  const planDigest = sha256Bytes(rawSource)
  await expect(liveCard(page).locator(`[title="${planDigest}"]`)).toContainText(planDigest.slice(0, 12))
  await page.screenshot({ path: join(screenshotDir, 'raw-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: join(screenshotDir, 'raw-mobile.png'), fullPage: true })
  writeRawPointer()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(liveCard(page)).not.toContainText('POLICY ADMISSION')
  await expect(liveCard(page)).toContainText('admission clear')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: join(screenshotDir, 'raw-resumed-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: join(screenshotDir, 'raw-resumed-mobile.png'), fullPage: true })
})
test.afterAll(async () => { await new Promise((resolve) => server.close(resolve)) })
test('refreshes active execution without losing annotation drafts at desktop and mobile widths', async ({ page }) => {
  const before = snapshot(runDir)
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(`${base}/#qa-browser-test/${FEATURE}/${RUN}`)
  await expect(liveCard(page)).toContainText('fixture-C')
  await expect(liveCard(page).locator('a')).toHaveText('evidence.json')
  await expectFresh(page)
  await page.screenshot({ path: join(screenshotDir, 'desktop.png'), fullPage: true })
  await page.locator('#L2').evaluate((node) => { const draft = document.createElement('textarea'); draft.id = 'live-test-draft'; draft.value = 'unfinished operator note'; node.appendChild(draft) })
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expectFresh(page)
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator('#live-test-draft')).toHaveValue('unfinished operator note')
  await page.locator('#live-test-draft').evaluate((node) => node.remove())
  await page.screenshot({ path: join(screenshotDir, 'mobile.png'), fullPage: true })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/run/**', (route) => route.abort('failed'))
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expectStale(page)
  await page.unroute('**/api/run/**')
  await rerenderStale(page, 'Exceptions only', 'stale-desktop.png')
  await page.setViewportSize({ width: 390, height: 844 })
  await rerenderStale(page, 'All phases', 'stale-mobile.png')
  expect(snapshot(runDir)).toEqual(before)
})
