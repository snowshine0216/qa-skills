#!/usr/bin/env node
import { chromium } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { startServer } from '../server.mjs'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { assertMainOwnedPath, createDashboardRoots } from '../lib/dashboardRoots.mjs'

const option = name => {
  const index = process.argv.indexOf(name)
  return index === -1 ? null : process.argv[index + 1]
}
const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const releaseId = option('--release') ?? '26.08'
const defaultEvidence = resolveAuthoritativeOutputPath(mainRoot, 'verification', 'confluence-corpus', 's7', 'index-parity.json')
const evidence = option('--evidence') ? assertMainOwnedPath(mainRoot, resolve(option('--evidence'))) : defaultEvidence
const stateRoot = join(dirname(evidence), '.parity-state')
const roots = Object.freeze({
  ...createDashboardRoots({ codeRoot: repoRoot, mainRoot }),
  stateRoot,
  syncRoot: join(stateRoot, 'sync'),
})
const server = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
const baseUrl = `http://127.0.0.1:${server.address().port}`

try {
  const manifest = JSON.parse(await readFile(join(roots.knowledgeRoot, 'sources', 'cqt-feature-qa', 'manifest.json'), 'utf8'))
  const artifactIndex = JSON.parse(await readFile(join(roots.knowledgeRoot, 'inventory', 'artifacts.json'), 'utf8'))
  const pilot = JSON.parse(await readFile(join(roots.mainRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases', 'golden-plans.json'), 'utf8'))
  const expectedArtifacts = artifactIndex.artifacts.length + (pilot.schema_version === 2 ? pilot.cases.length * 7 : 0)
  const release = await fetch(`${baseUrl}/api/releases/${releaseId}`).then(response => response.json())
  const artifacts = await fetch(`${baseUrl}/api/artifacts`).then(response => response.json())
  const evalRuns = await fetch(`${baseUrl}/api/eval-runs`).then(response => response.json())
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Release inventory' }).click()
  const uiRows = await page.locator('tbody tr').count()
  await browser.close()
  const checks = {
    manifest_to_api_discovered: manifest.counts.frozen_discovered === release.counts.discovered,
    manifest_to_api_accounted: manifest.counts.terminally_accounted === release.counts.accounted,
    api_to_ui_pages: release.pages.length === uiRows,
    index_and_pilot_to_api_artifacts: expectedArtifacts === artifacts.artifacts.length,
    evaluation_state_accounted: evalRuns.state === 'not-run' || evalRuns.runs.some(run => run.case_count === 33),
  }
  const report = {
    schema_version: 1,
    release: releaseId,
    counts: {
      manifest_discovered: manifest.counts.frozen_discovered,
      api_discovered: release.counts.discovered,
      api_accounted: release.counts.accounted,
      api_indexed: release.counts.indexed,
      ui_pages: uiRows,
      index_artifacts: artifactIndex.artifacts.length,
      pilot_component_artifacts: expectedArtifacts - artifactIndex.artifacts.length,
      api_artifacts: artifacts.artifacts.length,
    },
    checks,
    valid: Object.values(checks).every(Boolean),
  }
  await mkdir(dirname(evidence), { recursive: true })
  await writeFile(evidence, `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))
  if (!report.valid) process.exitCode = 1
} finally {
  await new Promise(resolveClose => server.close(resolveClose))
}
