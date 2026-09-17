// S5.2 (stageWiring): the ONE enrichment read between loadCoverageStatus and the prompt
// build in runFinalReport — snapshots + the Test objects table — behind one call so the
// 50-line driver does not gain a line. The objects read on THIS path is FAIL-OPEN (CI-3),
// exactly as finalReportSnapshots.mjs's own materializeObjectsSnapshot(...).catch(() => null):
// Stage 8 gains no new fail-closed path.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectReportEnrichment } from '../../lib/run-reporting/reportEnrichment.mjs'

const MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-01', title: 'One' }],
  execution_units: [{ id: 'u-1', source_scenario_id: 'scenario-01' }, { id: 'u-2', source_scenario_id: 'scenario-01' }],
  checks: [{ check_id: 'c1', unit_id: 'u-1', fixture_name: 'RPT_A' }, { check_id: 'c2', unit_id: 'u-2', fixture_name: 'RPT_A' }],
}
const OBJECTS = { strategy_objects: [{ name: 'RPT_A', object_type: 'report', object_id: 'AAAA', folder_path: 'Shared Reports/T', status: 'created' }], standalone_files: [] }
const tally = (results) => ({ allScenarioResults: results })

describe('collectReportEnrichment', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'enrich-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('returns the snapshots and a Test objects table restricted to the non-out_of_scope units', async () => {
    writeFileSync(join(dir, 'objects_to_create.json'), JSON.stringify(OBJECTS), 'utf8')
    const out = await collectReportEnrichment({
      runDir: dir, coverageManifest: MANIFEST,
      tally: tally([{ scenario_id: 'u-1', status: 'pass' }, { scenario_id: 'u-2', status: 'out_of_scope' }]),
    })
    expect(Object.keys(out.snapshots).sort()).toEqual(['objectsSnapshotPath', 'progressSnapshotPath', 'reviewSnapshotPath'])
    expect(out.testObjectsTable.rows.map((r) => r.unit_id)).toEqual(['u-1'])
    expect(out.testObjectsTable.rows[0]).toMatchObject({ alias: 'RPT_A', object_id: 'AAAA', identity_source: 'object_result', source: 'created' })
    expect(out.testObjectsTable.markdown).toContain('| u-1 | RPT_A | base (created) | RPT_A | AAAA | /Shared Reports/T | — |')
  })

  it('reads the objects store FAIL-OPEN: an ambiguous layout yields a table without aggregate identity instead of a throw', async () => {
    writeFileSync(join(dir, 'objects_to_create.json'), JSON.stringify(OBJECTS), 'utf8')
    mkdirSync(join(dir, 'objects_to_create'), { recursive: true })
    writeFileSync(join(dir, 'objects_to_create', 'manifest.json'), '{}', 'utf8')
    const out = await collectReportEnrichment({ runDir: dir, coverageManifest: MANIFEST, tally: tally([{ scenario_id: 'u-1', status: 'fail' }]) })
    expect(out.testObjectsTable.rows).toHaveLength(1)
    expect(out.testObjectsTable.rows[0]).toMatchObject({ alias: 'RPT_A', resolved: false, identity_source: null })
    expect(out.testObjectsTable.unresolved_aliases).toEqual(['RPT_A'])
  })

  it('yields the skipped table shape for a v1 run (no coverage manifest) and never throws', async () => {
    const out = await collectReportEnrichment({ runDir: dir, coverageManifest: null, tally: tally([{ scenario_id: 'scenario-01', status: 'pass' }]) })
    expect(out.testObjectsTable).toEqual({ rows: [], unresolved_aliases: [], markdown: '', inventory_lookup: 'skipped' })
    expect(out.snapshots).toEqual({ progressSnapshotPath: null, objectsSnapshotPath: null, reviewSnapshotPath: null })
  })
})
