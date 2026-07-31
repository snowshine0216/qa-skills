// skills/qa-artifact-map/scripts/test/run.endToEnd.qbtV1.test.mjs
//
// Real end-to-end test (subprocess, not internals): materializes Task 2's
// already-captured real BCIN-8324 (qa-browser-test v1 monolith shape) file
// list (scripts/test/fixtures/qbt-bcin8324-filelist.json — 1527 files,
// already trimmed of macOS cruft, already validated as zero-unclassified at
// the classify.mjs level by targets/qaBrowserTest.test.mjs) as real empty
// files under a temp directory, then invokes the REAL run.sh CLI as a
// subprocess with --no-summary and reopens the RENDERED workbook with
// exceljs. Materializing 1500+ files is an accepted, expected cost of a real
// end-to-end test — the "zero unclassified" claim only means something
// against the FULL real file list, not a shortcut subset.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn } from '../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ExcelJS from 'exceljs'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-artifact-map/scripts/run.sh'
const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/qbt-bcin8324-filelist.json', import.meta.url))
const ISSUE_KEY = 'BCIN-8324'
const SPAWN_TIMEOUT_MS = 30000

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

let tmp

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'qa-artifact-map-e2e-qbtv1-'))
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

describe('run.sh end-to-end: qa-browser-test v1 monolith (real BCIN-8324 file shape, 1527 files)', () => {
  it('renders a 3-sheet workbook with one row per fixture file and zero unclassified rows', async () => {
    const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))
    expect(fixture.length).toBeGreaterThan(1000) // guards against a silently-truncated fixture

    const outDir = join(tmp, 'output', 'qa-browser-test', ISSUE_KEY)
    mkdirSync(outDir, { recursive: true })
    materializeFixture(fixture, outDir)

    const r = spawnResilient('bash', [RUN_SH, outDir, '--no-summary'], {
      cwd: REPO_ROOT_REAL,
      encoding: 'utf8',
      env: process.env,
      timeout: SPAWN_TIMEOUT_MS,
    })
    expect(r.status, `run.sh did not exit cleanly :: ${describeSpawn(r)}`).toBe(0)

    const xlsxPath = join(outDir, `artifact_map_${ISSUE_KEY}.xlsx`)
    expect(existsSync(xlsxPath)).toBe(true)

    const workbook = await readWorkbook(xlsxPath)
    expect(workbook.worksheets.map((ws) => ws.name)).toEqual(['Stage Legend', 'Artifact Map', 'Run Summary'])

    const rows = readArtifactMapRows(workbook)
    expect(rows).toHaveLength(fixture.length)

    const unclassified = rows.filter((row) => row.stageId === 'unclassified')
    expect(unclassified).toEqual([])
    expect(rows.some((row) => String(row.typeLabel).includes('Unclassified'))).toBe(false)

    // Sanity check on the Stage Legend sheet: counts should spread across
    // multiple stages, not pile into one — a real v1 monolith run touches
    // stage1 (init), stage2 (dep classification), stage5 (object creation),
    // and stage6 (scenario execution) heavily.
    const legendSheet = workbook.getWorksheet('Stage Legend')
    const nonZeroStages = []
    legendSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return
      if (Number(row.getCell(5).value) > 0) nonZeroStages.push(row.getCell(1).value)
    })
    expect(nonZeroStages.length).toBeGreaterThan(1)
  }, 90000)
})
