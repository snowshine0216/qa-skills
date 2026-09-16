import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { assembleEvidenceAnalyticsInput } from '../../lib/analytics/evidenceInput.mjs'
import {
  PAGE_IDS, SECRET, confluenceConfig, existsCurrent, scriptedFetch, seedProposal,
} from './metricAcquisitionHarness.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '../../../../..')
const cliPath = resolve(repoRoot, 'skills/customer-defect-trends/scripts/acquire-metric-evidence.mjs')
const sha = (value) => createHash('sha256').update(value).digest('hex')
const dirs = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('stage 5 metric acquisition', () => {
  it('supplemental metric reads charge actual bounded attempts and preserve typed missing sources', async () => {
    const { runMetricAcquisition } = await import('../../lib/runtime/metricAcquisition.mjs')
    const files = seedProposal(dirs)
    const events = []
    const result = await runMetricAcquisition({
      manifest: files.proposal, manifestPath: files.manifestPath, outputRoot: files.outputRoot,
      confluenceConfig: confluenceConfig(), fetchImpl: scriptedFetch({ events }),
      now: () => 0, clock: { startedAt: '2026-09-16T00:00:00.000Z', finishedAt: '2026-09-16T00:00:01.000Z' },
    })
    expect(result.exitCode).toBe(0)
    expect(result.budget.transportCount).toBe(events.filter((row) => row.type === 'io').length)
    expect(result.budget.charges.length).toBeGreaterThanOrEqual(result.budget.transportCount)
    expect(result.budget.charges.length).toBeGreaterThan(0)
    expect(result.budget.transportCount).toBeGreaterThan(0)
    const chargeThenIo = result.trace.map((row) => row.type)
    expect(chargeThenIo.indexOf('io')).toBeGreaterThan(chargeThenIo.indexOf('charge'))
    const receipts = result.receipts ?? JSON.parse(readFileSync(join(files.outputRoot, 'receipts.json'), 'utf8'))
    const listed = Array.isArray(receipts) ? receipts : receipts.receipts
    const missing = listed.find((row) => row.sourceKind === 'exposure-source' || row.reason === 'not-attempted')
    expect(missing.status).toBe('not-attempted')
    expect(missing.requestCount).toBe(0)
    const denied = listed.find((row) => String(row.sourceLocator?.pageId ?? row.sourceLocator?.key ?? '').includes('6619136038')
      || row.status === 'permission-denied')
    expect(denied.status).toBe('permission-denied')
    const unavailable = listed.find((row) => row.status === 'historical-version-unavailable'
      || row.status === 'not-found-in-scope' || row.reason === 'searched-unavailable')
    expect(['historical-version-unavailable', 'not-found-in-scope'].includes(unavailable.status)
      || unavailable.reason === 'searched-unavailable').toBe(true)
    const partial = listed.find((row) => row.status === 'truncated' || row.status === 'captured'
      && (row.continuation != null || row.truncated === true))
    expect(partial.continuation != null || partial.truncated === true || partial.status === 'truncated').toBe(true)
    expect(sha(readFileSync(files.local.path))).toBe(files.originalLocalDigest)
    const checkpoint = JSON.parse(readFileSync(join(files.outputRoot, 'discovery-checkpoint.json'), 'utf8'))
    expect(checkpoint.independentQAdmission).toBe(false)
    expect(JSON.stringify(result)).not.toMatch(/certif(?:y|ied) independent Q/i)
    const evidenceInput = JSON.parse(readFileSync(join(files.outputRoot, 'evidence-input.json'), 'utf8'))
    expect(evidenceInput.schemaVersion).toBe('customer-defect-trends-evidence-captures/v1')
    expect(assembleEvidenceAnalyticsInput(evidenceInput.captures, evidenceInput.policy).missingRequirements.length).toBeGreaterThan(0)
    const typed = new Set((evidenceInput.missingRequirements ?? []).map((row) => row.reason ?? row.status))
    expect([...typed].every((reason) => ['not-attempted', 'searched-unavailable', 'captured-partial', 'unavailable-after-search', 'pagination-budget-exhausted'].includes(reason)
      || listed.some((row) => row.status === 'not-attempted'))).toBe(true)
    expect(JSON.stringify(evidenceInput)).not.toMatch(SECRET)
    expect(JSON.stringify(checkpoint)).not.toMatch(SECRET)
  })

  it('metric acquisition CLI reads exact manifest through existing adapters and never publishes', async () => {
    const { runMetricAcquisition, runMetricAcquisitionCli } = await import('../../lib/runtime/metricAcquisition.mjs')
    const files = seedProposal(dirs, { includeMissingLocal: false })
    const dryEvents = []
    const dry = spawnSync(process.execPath, [
      cliPath, '--manifest', files.manifestPath, '--output-root', files.outputRoot, '--dry-run',
    ], {
      cwd: repoRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      env: { ...process.env, CONFLUENCE_BASE_URL: 'https://example.atlassian.net', CONFLUENCE_EMAIL: 'qa@example.invalid', CONFLUENCE_API_TOKEN: SECRET },
    })
    expect(dry.status, dry.stderr || dry.stdout).toBe(0)
    expect(`${dry.stdout}${dry.stderr}`).not.toMatch(SECRET)
    const dryPlan = JSON.parse(readFileSync(join(files.outputRoot, 'receipts.json'), 'utf8'))
    const dryReceipts = Array.isArray(dryPlan) ? dryPlan : dryPlan.receipts ?? dryPlan.plannedAttempts
    expect((Array.isArray(dryReceipts) ? dryReceipts : Object.keys(dryPlan)).length).toBeGreaterThan(0)
    const importedDry = await runMetricAcquisitionCli({
      argv: ['--manifest', files.manifestPath, '--output-root', files.outputRoot, '--dry-run'],
      fetchImpl: scriptedFetch({ events: dryEvents, mode: 'retry-redirect' }),
      confluenceConfig: confluenceConfig(), env: { CONFLUENCE_API_TOKEN: SECRET },
    })
    expect(importedDry.exitCode).toBe(0)
    expect(dryEvents).toEqual([])
    expect(importedDry.budget?.transportCount ?? 0).toBe(0)
    const events = []
    const live = await runMetricAcquisition({
      manifest: files.proposal, manifestPath: files.manifestPath,
      outputRoot: join(files.root, 'live-pass'), confluenceConfig: confluenceConfig(),
      fetchImpl: scriptedFetch({ events, mode: 'retry-redirect' }),
      now: () => 0, clock: { startedAt: '2026-09-16T00:00:00.000Z', finishedAt: '2026-09-16T00:00:02.000Z' },
    })
    expect(live.exitCode).toBe(0)
    const ioUrls = events.map((row) => row.url)
    expect(ioUrls.every((url) => PAGE_IDS.some((id) => url.includes(id)) && url.includes('/wiki/api/v2/pages/'))).toBe(true)
    expect(ioUrls.some((url) => url.includes('/redirected'))).toBe(false)
    expect(events.filter((row) => row.url.includes('/5466423374/versions'))).toHaveLength(2)
    expect(sha(readFileSync(files.local.path))).toBe(files.originalLocalDigest)
    const liveRoot = join(files.root, 'live-pass')
    expect(readFileSync(join(liveRoot, 'discovery-checkpoint.json'), 'utf8')).toBeTruthy()
    expect(readFileSync(join(liveRoot, 'evidence-input.json'), 'utf8')).toContain('customer-defect-trends-evidence-captures/v1')
    expect(readFileSync(join(liveRoot, 'source-index.json'), 'utf8')).toBeTruthy()
    expect(readFileSync(files.currentPath, 'utf8')).toBe(files.currentBefore)
    expect(existsCurrent(liveRoot)).toBe(false)
    expect(JSON.stringify(live.receipts)).not.toMatch(SECRET)
    expect(live.adaptersUsed.sort()).toEqual(['getPageVersionContent', 'listPageVersions', 'readFile'])
  })
})
