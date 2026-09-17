// The `campaign-report <featureRoot>` direct verb (S5.3, OD-S5-3): the positional is the
// FEATURE ROOT, so it is dispatched before refuseIfInvalidated and opens no trace bracket.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { seedCampaignFeature, LEGACY_DIR, RUN_A, RUN_C } from './helpers/seedCampaignFeature.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUN_STAGE = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const NODE = process.execPath
const TWO_SPAWN_BUDGET_MS = 85000

const cleanups = []
afterEach(() => {
  while (cleanups.length > 0) rmSync(cleanups.pop(), { recursive: true, force: true })
})

const spawnVerb = (featureRoot) => spawnResilient(NODE, [RUN_STAGE, 'campaign-report', featureRoot], {
  encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})

describe('campaign-report verb', () => {
  it('campaign-report verb refuses a path without runs/ with exit 3 and writes the report with exit 0 for a seeded feature root', { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s5-campaign-cli-'))
    cleanups.push(tmp)
    const noRuns = join(tmp, 'NO-RUNS')
    const refused = spawnVerb(noRuns)
    expect(refused.status).toBe(3)
    expect(`${refused.stdout}${refused.stderr}`).toContain(`CAMPAIGN_REPORT_REFUSED (feature_root_not_found): ${noRuns}`)
    expect(existsSync(join(noRuns, 'campaign_report.md'))).toBe(false)

    const { featureRoot, tmp: seededTmp } = await seedCampaignFeature()
    cleanups.push(seededTmp)
    const before = readdirSync(join(featureRoot, 'runs', RUN_A)).sort()
    const written = spawnVerb(featureRoot)
    expect(written.status, written.stderr).toBe(0)
    expect(written.stdout).toMatch(new RegExp(`^CAMPAIGN_REPORT_WRITTEN ${featureRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/campaign_report\\.md runs=3 scenarios=3 invalidated=2$`, 'm'))
    const md = readFileSync(join(featureRoot, 'campaign_report.md'), 'utf8')
    expect(md).toMatch(/^# Campaign report — BCIN-S5$/m)
    expect(md).toContain(`- ${RUN_C} — invalidated (marker)`)
    expect(md).toContain(`- ${LEGACY_DIR} — invalidated_legacy (moved_md)`)
    expect(JSON.parse(readFileSync(join(featureRoot, 'campaign_report.json'), 'utf8')).schema_version).toBe(1)
    // No run dir was touched: no trace bracket, no state rewrite.
    expect(readdirSync(join(featureRoot, 'runs', RUN_A)).sort()).toEqual(before)
    expect(existsSync(join(featureRoot, 'runs', RUN_A, 'trace.jsonl'))).toBe(false)
  })
})
