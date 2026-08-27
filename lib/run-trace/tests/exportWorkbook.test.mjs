// X1 — the durable index, the exceljs writer, and the CLI that joins them.
//
// The row rules are pinned by workbookRows.test.mjs; this file is about the I/O
// boundary: does the index find both skills' records, does the emitted file
// actually open, and does the CLI refuse rather than write an empty workbook.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { readDurableRecords } from '../workbook/durableIndex.mjs'
import { buildWorkbook, SHEET_NAMES } from '../workbook/rows.mjs'
import { writeWorkbookFile } from '../workbook/writer.mjs'
import { parseArgs, exportWorkbookCli } from '../cli/exportWorkbook.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CLI = join(HERE, '..', 'cli', 'exportWorkbook.mjs')
const CREATED = '2026-07-28T12:00:00.000Z'

let mainRoot

function seedRecord({ skill, feature, runId, stages = [], status = 'finalized' }) {
  const dir = join(mainRoot, 'runs', skill, feature)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${runId}.json`), JSON.stringify({
    report_schema_version: 1,
    generated_at: CREATED,
    run: {
      skill, feature, run_id: runId, run_key: 'k', status,
      started_at: '2026-07-28T10:00:00.000Z', finalized_at: '2026-07-28T11:00:00.000Z',
      provenance: { version_at_start: '0.15.55.0', flags: [] },
    },
    stages: stages.map((stage, index) => ({
      gate: stage, stage, index, post_completion: false, ran: index === 0, outcome: index === 0 ? 'closed' : 'not_run', attempts: [],
    })),
    units: [], artifacts: [], llm_calls: [],
    errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
    metrics: {},
    completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
    trace_health: { lines_total: 2, unparsable_lines: 0, write_failures: [] },
  }, null, 2))
}

beforeEach(() => {
  mainRoot = mkdtempSync(join(tmpdir(), 'run-trace-workbook-'))
})

afterEach(() => {
  rmSync(mainRoot, { recursive: true, force: true })
})

describe('readDurableRecords', () => {
  it('finds every skill without being told their names', () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    seedRecord({ skill: 'qa-plan-orchestrator', feature: 'BCIN-1', runId: 'run-a', stages: ['phase0'] })

    const records = readDurableRecords({ mainRoot })
    expect(records.map((record) => record.run.skill).sort()).toEqual(['qa-browser-test', 'qa-plan-orchestrator'])
  })

  it('narrows by skill and by feature', () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-2', runId: 'run-a', stages: ['init'] })
    seedRecord({ skill: 'qa-plan-orchestrator', feature: 'BCIN-1', runId: 'run-a', stages: ['phase0'] })

    expect(readDurableRecords({ mainRoot, skill: 'qa-browser-test' })).toHaveLength(2)
    expect(readDurableRecords({ mainRoot, feature: 'BCIN-1' })).toHaveLength(2)
    expect(readDurableRecords({ mainRoot, skill: 'qa-browser-test', feature: 'BCIN-2' })).toHaveLength(1)
  })

  it('skips an unparseable record whole rather than admitting part of it', () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    writeFileSync(join(mainRoot, 'runs', 'qa-browser-test', 'BCIN-1', 'run-b.json'), '{ truncated')

    const records = readDurableRecords({ mainRoot })
    expect(records).toHaveLength(1)
    expect(records[0].run.run_id).toBe('run-a')
  })

  it('answers an empty list when nothing is indexed yet', () => {
    expect(readDurableRecords({ mainRoot })).toEqual([])
  })
})

describe('writeWorkbookFile', () => {
  it('emits a file Excel can open — read back through the same OOXML parser', async () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init', 'execution'] })
    const out = join(mainRoot, 'workbook.xlsx')

    await writeWorkbookFile(buildWorkbook(readDurableRecords({ mainRoot })), out, { created: CREATED })

    const reopened = new ExcelJS.Workbook()
    await reopened.xlsx.readFile(out)
    expect(reopened.worksheets.map((sheet) => sheet.name)).toEqual([...SHEET_NAMES])

    const phases = reopened.getWorksheet('Phases')
    // Header + one row per phase of the one indexed run, never-run phases included.
    expect(phases.rowCount).toBe(3)
    expect(phases.getRow(1).values.slice(1, 4)).toEqual(['skill', 'feature', 'run_id'])
    expect(phases.getRow(2).getCell(1).value).toBe('qa-browser-test')
    expect(phases.getRow(1).font.bold).toBe(true)
  })

  it('is a real OOXML package, not a renamed zip of something else', async () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    const out = join(mainRoot, 'workbook.xlsx')
    await writeWorkbookFile(buildWorkbook(readDurableRecords({ mainRoot })), out, { created: CREATED })

    const zip = await JSZip.loadAsync(readFileSync(out))
    // The two parts Excel refuses to open a file without.
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml']))
  })

  it('pins every OOXML member timestamp when created is supplied', async () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    const out = join(mainRoot, 'workbook.xlsx')
    await writeWorkbookFile(buildWorkbook(readDurableRecords({ mainRoot })), out, { created: CREATED })

    const zip = await JSZip.loadAsync(readFileSync(out))
    expect([...new Set(Object.values(zip.files).map((entry) => entry.date.toISOString()))]).toEqual([CREATED])
  })

  it('creates the output directory when it does not exist', async () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    const out = join(mainRoot, 'nested', 'deeper', 'workbook.xlsx')
    await writeWorkbookFile(buildWorkbook(readDurableRecords({ mainRoot })), out, { created: CREATED })
    expect(existsSync(out)).toBe(true)
  })
})

describe('exportWorkbookCli', () => {
  it('requires --out', () => {
    expect(parseArgs([]).error).toMatch(/--out/)
    expect(parseArgs(['--out', 'x.xlsx', '--nope']).error).toMatch(/--nope/)
  })

  it('writes a workbook covering both skills and names the row counts', async () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init', 'execution'] })
    seedRecord({ skill: 'qa-plan-orchestrator', feature: 'BCIN-1', runId: 'run-a', stages: ['phase0'] })
    const out = join(mainRoot, 'workbook.xlsx')

    const logged = []
    const code = await exportWorkbookCli(
      ['--out', out, '--main-root', mainRoot, '--created-at', CREATED],
      { log: (line) => logged.push(line), error: () => {} },
    )

    expect(code).toBe(0)
    expect(existsSync(out)).toBe(true)
    expect(logged[0]).toContain('2 run(s)')
    expect(logged[0]).toContain('Phases=3')
  })

  // The failure this refuses is a workbook that opens, looks fine, and covers
  // nothing — far worse than a non-zero exit that says so.
  it('exits 3 rather than writing an empty workbook', async () => {
    const out = join(mainRoot, 'workbook.xlsx')
    const errors = []
    const code = await exportWorkbookCli(
      ['--out', out, '--main-root', mainRoot],
      { log: () => {}, error: (line) => errors.push(line) },
    )
    expect(code).toBe(3)
    expect(existsSync(out)).toBe(false)
    expect(errors.join('\n')).toContain('NO_DURABLE_RECORDS')
  })

  // `<main-root>/runs/` is a real directory an operator puts things in — the
  // main checkout has a `runs/BCIN-8729/context/` holding two unrelated files.
  // Counting files read rather than runs built would claim runs the workbook
  // does not contain, and would turn "nothing indexed" into a workbook with a
  // header and no rows.
  it('does not count a JSON file under runs/ that is not a run report', async () => {
    mkdirSync(join(mainRoot, 'runs', 'BCIN-9999', 'context'), { recursive: true })
    writeFileSync(join(mainRoot, 'runs', 'BCIN-9999', 'context', 'runtime_setup.json'), JSON.stringify({ some: 'thing' }))

    const out = join(mainRoot, 'workbook.xlsx')
    const errors = []
    expect(await exportWorkbookCli(['--out', out, '--main-root', mainRoot], { log: () => {}, error: (l) => errors.push(l) })).toBe(3)
    expect(existsSync(out)).toBe(false)

    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    const logged = []
    expect(await exportWorkbookCli(['--out', out, '--main-root', mainRoot, '--created-at', CREATED], { log: (l) => logged.push(l), error: () => {} })).toBe(0)
    expect(logged[0]).toContain('1 run(s)')
  })

  it('produces byte-identical files for the same records', async () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    const io = { log: () => {}, error: () => {} }
    const first = join(mainRoot, 'a.xlsx')
    const second = join(mainRoot, 'b.xlsx')

    await exportWorkbookCli(['--out', first, '--main-root', mainRoot, '--created-at', CREATED], io)
    await exportWorkbookCli(['--out', second, '--main-root', mainRoot, '--created-at', CREATED], io)

    expect(readFileSync(first).equals(readFileSync(second))).toBe(true)
  })

  // Never exercised by the calls above, per this repo's "never mock the module
  // under test" rule.
  it('runs as a subprocess and exits with the code it returned', { timeout: 85000 }, () => {
    seedRecord({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: ['init'] })
    const out = join(mainRoot, 'sub.xlsx')

    const ok = spawnResilient(process.execPath, [CLI, '--out', out, '--main-root', mainRoot, '--created-at', CREATED], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(ok.status).toBe(0)
    expect(existsSync(out)).toBe(true)

    const usage = spawnResilient(process.execPath, [CLI], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(usage.status).toBe(2)
    expect(usage.stderr).toContain('Usage:')
  })
})
