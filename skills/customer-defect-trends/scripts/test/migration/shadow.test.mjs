import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { shadowReportPath } from '../../lib/migration/paths.mjs'
import { CHANGE_ATTRIBUTION, SHADOW_REPORT_SCHEMA_VERSION } from '../../lib/migration/schema.mjs'
import { runShadow } from '../../lib/migration/shadow.mjs'
import {
  baselineBundle,
  plantSnapshotTree,
  shadowBundle,
} from './fixtures/bundles.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-migration-shadow-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('runShadow', () => {
  it('never writes into baselineRoot and writes a report JSON under shadowRoot', async () => {
    const baselineRoot = tempRoot()
    const shadowRoot = tempRoot()
    await plantSnapshotTree(baselineRoot, baselineBundle())
    await plantSnapshotTree(shadowRoot, shadowBundle())
    const sentinel = join(baselineRoot, 'SENTINEL')
    writeFileSync(sentinel, 'do-not-touch\n')
    const at = new Date('2026-01-01T00:00:00.000Z')
    utimesSync(sentinel, at, at)
    const beforeStat = statSync(sentinel)
    const beforeText = readFileSync(sentinel, 'utf8')
    const beforeListing = JSON.stringify(statSync(baselineRoot))

    const result = await runShadow({ baselineRoot, shadowRoot })
    const reportPath = shadowReportPath(shadowRoot)
    expect(result.reportPath).toBe(reportPath)
    expect(existsSync(reportPath)).toBe(true)
    const report = JSON.parse(readFileSync(reportPath, 'utf8'))
    expect(report.schemaVersion).toBe(SHADOW_REPORT_SCHEMA_VERSION)
    expect(report.canAutoAccept).toBe(false)
    expect(report.automaticReleaseClearance).toBe(false)
    expect(report.certifiedAutomaticGroups).toEqual([])
    expect(report.attributed.every((row) => CHANGE_ATTRIBUTION.includes(row.attribution))).toBe(true)

    expect(readFileSync(sentinel, 'utf8')).toBe(beforeText)
    expect(statSync(sentinel).mtimeMs).toBe(beforeStat.mtimeMs)
    expect(JSON.stringify(statSync(baselineRoot))).toBe(beforeListing)
    expect(existsSync(join(baselineRoot, 'migration'))).toBe(false)
  })
})
