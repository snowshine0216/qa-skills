// skills/qa-artifact-map/scripts/test/run.endToEnd.qbtV2.test.mjs
//
// Real end-to-end test (subprocess, not internals) covering the two v2/v3
// qa-browser-test on-disk shapes, each materialized from Task 2's
// already-captured real file lists:
//
//   - qbt-bcin8194-preregen-filelist.json: the v2 canonical sharded shape
//     (objects_to_create/, test_progress/, derived/, archive/ — from the real
//     BCIN-8194.bak-20260724-preregen run).
//   - qbt-bcin8194-iterates-filelist.json: the current BCIN-8194 run's
//     Iterates / coverage-contract-v3 unit-journal shape (scenarios/campaign_*
//     units, coverage_v3_unit_journal.json, etc).
//
// Both are validated as zero-unclassified at the classify.mjs level by
// targets/qaBrowserTest.test.mjs; this file re-asserts that against the
// RENDERED workbook produced by the real run.sh subprocess CLI, which that
// unit-level test cannot exercise.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn } from '../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ExcelJS from 'exceljs'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-artifact-map/scripts/run.sh'
const SPAWN_TIMEOUT_MS = 20000

function materializeFixture(relPaths, outDir) {
  for (const relPath of relPaths) {
    const absPath = join(outDir, relPath)
    mkdirSync(dirname(absPath), { recursive: true })
    writeFileSync(absPath, '')
  }
}

async function readWorkbook(xlsxPath) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(xlsxPath)
  return workbook
}

function readArtifactMapRows(workbook) {
  const sheet = workbook.getWorksheet('Artifact Map')
  const rows = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return
    rows.push({ stageId: row.getCell(2).value, typeLabel: row.getCell(5).value })
  })
  return rows
}

const CASES = [
  {
    label: 'v2 canonical sharded shape (BCIN-8194.bak-20260724-preregen)',
    fixturePath: fileURLToPath(new URL('./fixtures/qbt-bcin8194-preregen-filelist.json', import.meta.url)),
    issueKey: 'BCIN-8194.bak-20260724-preregen',
  },
  {
    label: 'Iterates / unit-journal shape (current BCIN-8194)',
    fixturePath: fileURLToPath(new URL('./fixtures/qbt-bcin8194-iterates-filelist.json', import.meta.url)),
    issueKey: 'BCIN-8194',
  },
]

let tmp

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'qa-artifact-map-e2e-qbtv2-'))
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

describe.each(CASES)('run.sh end-to-end: qa-browser-test v2/v3 — $label', ({ fixturePath, issueKey }) => {
  it('renders a 3-sheet workbook with one row per fixture file and zero unclassified rows', async () => {
    const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'))
    expect(fixture.length).toBeGreaterThan(0)

    const outDir = join(tmp, 'output', 'qa-browser-test', issueKey)
    mkdirSync(outDir, { recursive: true })
    materializeFixture(fixture, outDir)

    const r = spawnResilient('bash', [RUN_SH, outDir, '--no-summary'], {
      cwd: REPO_ROOT_REAL,
      encoding: 'utf8',
      env: process.env,
      timeout: SPAWN_TIMEOUT_MS,
    })
    expect(r.status, `run.sh did not exit cleanly :: ${describeSpawn(r)}`).toBe(0)

    const xlsxPath = join(outDir, `artifact_map_${issueKey}.xlsx`)
    expect(existsSync(xlsxPath)).toBe(true)

    const workbook = await readWorkbook(xlsxPath)
    expect(workbook.worksheets.map((ws) => ws.name)).toEqual(['Stage Legend', 'Artifact Map', 'Run Summary'])

    const rows = readArtifactMapRows(workbook)
    expect(rows).toHaveLength(fixture.length)

    const unclassified = rows.filter((row) => row.stageId === 'unclassified')
    expect(unclassified).toEqual([])
    expect(rows.some((row) => String(row.typeLabel).includes('Unclassified'))).toBe(false)
  }, 60000)
})
