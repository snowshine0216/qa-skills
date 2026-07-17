import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifyExport } from '../lib/handlers/verifyExport.mjs'

const SHARE_ICON = '[class*=icon-tb_share]'
const EXPORT_BTN = '.mstrd-Button--hot.mstrd-Button--lg'
const dirs = []

// Boundary mock: agent-browser via ctx.runCommand(argv), with a REAL temp dir for the download so the
// handler's statSync runs unmocked. The Share menu's export section loads asynchronously (live on
// 10.23.39.109 it renders "Exporting ... / Loading..." placeholders first) — `visibleAfterPolls`
// models how many 1s polls pass before the export item finally renders.
function mockCtx({
  visibleAfterPolls = 0,
  shareClickFails = false,
  menuClickFails = false,
  exportDialogFails = false,
  downloadFails = false,
  downloadWritesFile = true,
  bodyText = '',
  findFails = false,
  part = 'part1-dashboard',
  dir: sharedDir,
} = {}) {
  const dir = sharedDir ?? mkdtempSync(join(tmpdir(), 'ocu-export-'))
  if (!sharedDir) dirs.push(dir)
  const calls = []
  let polls = 0
  let itemVisible = visibleAfterPolls === 0
  const runCommand = (argv) => {
    calls.push(argv)
    if (argv[0] === 'click' && argv[1] === SHARE_ICON) {
      return shareClickFails
        ? { status: 1, stdout: '', stderr: 'no such element' }
        : { status: 0, stdout: '', stderr: '' }
    }
    if (argv[0] === 'wait' && argv[1] === '1000') {
      polls += 1
      if (polls >= visibleAfterPolls) itemVisible = true
      return { status: 0, stdout: '', stderr: '' }
    }
    if (argv[0] === 'wait' && argv[1] === EXPORT_BTN) {
      return exportDialogFails ? { status: 1, stdout: '', stderr: 'timeout' } : { status: 0, stdout: '', stderr: '' }
    }
    if (argv[0] === 'find' && argv[1] === 'text') {
      const fails = findFails || (menuClickFails && argv[3] === 'click')
      return fails ? { status: 1, stdout: '', stderr: 'not found' } : { status: 0, stdout: '', stderr: '' }
    }
    if (argv[0] === 'get' && argv[1] === 'text') return { status: 0, stdout: bodyText, stderr: '' }
    if (argv[0] === 'eval') return { status: 0, stdout: JSON.stringify(itemVisible), stderr: '' }
    if (argv[0] === 'download') {
      if (downloadFails) return { status: 1, stdout: '', stderr: 'download timed out' }
      if (downloadWritesFile) writeFileSync(argv[2], 'xlsx-bytes')
      return { status: 0, stdout: '', stderr: '' }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: dir, downloadDir: dir, part, runCommand, calls }
}

const shareClicks = (ctx) => ctx.calls.filter((c) => c[0] === 'click' && c[1] === SHARE_ICON).length

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

describe('verifyExport', () => {
  it('opens the Share menu once and waits out a slow-loading export item', async () => {
    // Re-clicking Share would TOGGLE the menu shut and restart the async load — the retry that was
    // meant to help is what prevented the item from ever rendering.
    const ctx = mockCtx({ visibleAfterPolls: 8 })
    const r = await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(r.status).toBe('ok')
    expect(shareClicks(ctx)).toBe(1)
  })

  it('does not click Share when the item is already visible', async () => {
    // A back-to-back Excel->PDF export leaves the menu open; a blind click would close it.
    const ctx = mockCtx({ visibleAfterPolls: 0 })
    const r = await verifyExport({ format: 'pdf', menu: 'Export to PDF' }, ctx)
    expect(r.status).toBe('ok')
    expect(shareClicks(ctx)).toBe(0)
  })

  it('captures the download and reports its size', async () => {
    const ctx = mockCtx()
    const r = await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(r.status).toBe('ok')
    expect(r.download.size).toBeGreaterThan(0)
  })

  it('fails when the export item never renders', async () => {
    const ctx = mockCtx({ visibleAfterPolls: Number.MAX_SAFE_INTEGER })
    const r = await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/Share menu did not open/)
  })

  it('gives up after a bounded poll without ever re-clicking Share', async () => {
    // The poll must terminate (30 x 1s) and must still click exactly once on the way out — a retry
    // loop here is precisely the bug the single-click rewrite removed.
    const ctx = mockCtx({ visibleAfterPolls: Number.MAX_SAFE_INTEGER })
    await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(shareClicks(ctx)).toBe(1)
    expect(ctx.calls.filter((c) => c[0] === 'wait' && c[1] === '1000')).toHaveLength(30)
  })

  it('fails fast when the Share icon itself is missing', async () => {
    const ctx = mockCtx({ visibleAfterPolls: Number.MAX_SAFE_INTEGER, shareClickFails: true })
    const r = await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toBe('Share icon not found')
    // no point polling 30s for a menu that was never opened
    expect(ctx.calls.some((c) => c[0] === 'wait' && c[1] === '1000')).toBe(false)
  })

  it('fails when the export menu item cannot be clicked', async () => {
    const ctx = mockCtx({ menuClickFails: true })
    const r = await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/menu not found: Export to Excel/)
  })

  it('fails when the Export Settings dialog never appears', async () => {
    const ctx = mockCtx({ exportDialogFails: true })
    const r = await verifyExport({ format: 'pdf', menu: 'Export to PDF' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/Export settings dialog did not appear/)
  })

  it('fails when the download command errors', async () => {
    const ctx = mockCtx({ downloadFails: true })
    const r = await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/download failed: download timed out/)
  })

  it('fails when the download reports success but no file lands', async () => {
    const ctx = mockCtx({ downloadWritesFile: false })
    const r = await verifyExport({ format: 'pdf', menu: 'Export to PDF' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/no \.pdf file at/)
  })

  it('records the download on ctx for later parts to assert against', async () => {
    const ctx = mockCtx()
    await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(ctx.lastDownload).toEqual({ size: 10, name: 'part1-dashboard-xlsx.xlsx' })
  })

  it('names the download per part so one part cannot overwrite another', async () => {
    // Every part shares one downloadDir. A fixed filename made part2's export land on part1's file.
    const ctx = mockCtx({ part: 'part2-report' })
    await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, ctx)
    expect(ctx.lastDownload.name).toBe('part2-report-xlsx.xlsx')
  })

  it('does not pass on a stale file when the export produces no download', async () => {
    // REGRESSION: parts share downloadDir and --resume reuses runDir, so a leftover file from an
    // earlier part/run sat at `dest`. statSync found it, size > 0, and a BROKEN export reported ok.
    const dir = mkdtempSync(join(tmpdir(), 'ocu-export-'))
    dirs.push(dir)
    const first = mockCtx({ dir, part: 'part1-dashboard' })
    await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, first)

    // Same part re-exports (a resumed run) but the export is broken: the CLI exits 0, no file lands.
    const second = mockCtx({ dir, part: 'part1-dashboard', downloadWritesFile: false })
    const r = await verifyExport({ format: 'xlsx', menu: 'Export to Excel' }, second)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/no \.xlsx file at/)
  })
})

describe('verifyExport action:openObject', () => {
  it('opens an object by name and returns its body text', async () => {
    const ctx = mockCtx({ bodyText: 'Revenue by Year' })
    const r = await verifyExport({ action: 'openObject', name: 'Sanity Report' }, ctx)
    expect(r.status).toBe('ok')
    expect(r.text).toBe('Revenue by Year')
    expect(ctx.calls).toContainEqual(['find', 'text', 'Sanity Report', 'click'])
    // never touches the Share flow
    expect(shareClicks(ctx)).toBe(0)
  })

  it('fails when the named object is not on the page', async () => {
    const ctx = mockCtx({ findFails: true })
    const r = await verifyExport({ action: 'openObject', name: 'Missing Report' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toBe('object not found: Missing Report')
  })
})
