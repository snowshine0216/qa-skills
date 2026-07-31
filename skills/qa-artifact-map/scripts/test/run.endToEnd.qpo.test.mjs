// skills/qa-artifact-map/scripts/test/run.endToEnd.qpo.test.mjs
//
// Real end-to-end test (subprocess, not internals): materializes Task 2's
// already-captured real BCIN-8194 (qa-plan-orchestrator) file list
// (scripts/test/fixtures/qpo-bcin8194-filelist.json — already trimmed of
// .DS_Store/macOS cruft, already validated as zero-unclassified at the
// classify.mjs level by targets/qaPlanOrchestrator.test.mjs) as real empty
// files under a temp directory laid out exactly like a real
// output/qa-plan-orchestrator/<KEY>/ folder, then invokes the REAL run.sh CLI
// as a subprocess with --no-summary and reopens the RENDERED workbook with
// exceljs. The acceptance criterion this guards is about the rendered output
// specifically (not just the classifier's in-memory result, which the
// targets/ drift-guard test already covers) — a bug in render.mjs, walk.mjs's
// exclusions, or the run.sh/runPhase.mjs CLI plumbing itself would not be
// caught by that unit-level test alone.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn } from '../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ExcelJS from 'exceljs'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-artifact-map/scripts/run.sh'
const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/qpo-bcin8194-filelist.json', import.meta.url))
const ISSUE_KEY = 'BCIN-8194'
const SPAWN_TIMEOUT_MS = 20000

// Materializes every relative path in `relPaths` as a real, empty file under
// `outDir` (creating parent directories as needed) — the deterministic
// pipeline never reads file contents, only paths/sizes/mtimes (walk.mjs),
// so empty content is a faithful stand-in for the real run's files.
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

// Reads the Artifact Map sheet's data rows (skipping the header), pulling the
// Phase (stageId) and Type / Description columns — exactly the columns
// render.mjs's ARTIFACT_MAP_HEADER positions at 2 and 5.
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
  tmp = mkdtempSync(join(tmpdir(), 'qa-artifact-map-e2e-qpo-'))
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

describe('run.sh end-to-end: qa-plan-orchestrator (real BCIN-8194 file shape)', () => {
  it('renders a 3-sheet workbook with one row per fixture file and zero unclassified rows', async () => {
    const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))
    expect(fixture.length).toBeGreaterThan(0)

    // Laid out under output/qa-plan-orchestrator/<KEY>/ so --target auto-
    // detection (registry.mjs's pathPrefix match) exercises the real path,
    // the same as an operator would invoke this skill.
    const outDir = join(tmp, 'output', 'qa-plan-orchestrator', ISSUE_KEY)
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

    // walk.mjs's self-exclusions (.DS_Store, run-state/narrative sidecars,
    // Excel lock files, a prior self-output xlsx) do not match anything in
    // this fixture list (verified when the fixture was captured), so the
    // rendered Artifact Map row count must equal the fixture length exactly.
    const rows = readArtifactMapRows(workbook)
    expect(rows).toHaveLength(fixture.length)

    // The key assertion: zero unclassified rows against the FULL real file
    // list, checked against the RENDERED xlsx (not just classify.mjs's
    // in-memory result).
    const unclassified = rows.filter((row) => row.stageId === 'unclassified')
    expect(unclassified).toEqual([])
    expect(rows.some((row) => String(row.typeLabel).includes('Unclassified'))).toBe(false)
  }, 60000)
})
