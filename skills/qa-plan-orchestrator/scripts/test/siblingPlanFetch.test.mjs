import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { selectSiblingPlans, fetchSiblingPlans, buildDefaultDeps, newestMonthFolders } from '../lib/siblingPlanFetch.mjs'

// Fix round 1, Finding 2: the 0_Feature index's DIRECT children are month
// folders (e.g. "2026-05"), not "F#####:" QA-plan pages — those live one
// level deeper. selectSiblingPlans now consumes a two-level structure
// (`[{ folder: {id, title}, pages: [{id, title}] }]`, one entry per month
// folder) so matchTerms actually run against real plan-page titles.
// Newest-first is by month-folder NAME descending (the CLI's JSON `children`
// output carries no `lastModified` field at any depth — verified against the
// installed confluence-cli source — so that field is dead and no longer used),
// then original page order within a folder.
describe('selectSiblingPlans (pure — D5: two-level filter, cap 5, month-name-descending then page order)', () => {
  const monthFolders = [
    {
      folder: { id: 'm1', title: '2026-05' },
      pages: [
        { id: '1', title: 'Advanced Sort report editor' },
        { id: '3', title: 'Dashboard mosaic selection' },
      ],
    },
    {
      folder: { id: 'm2', title: '2026-06' },
      pages: [
        { id: '4', title: 'Report editor tree browse' },
      ],
    },
    {
      folder: { id: 'm3', title: '2026-07' },
      pages: [
        { id: '2', title: 'Report view filter editor' },
        { id: '5', title: 'Unrelated dashboard page' },
      ],
    },
  ]
  it('keeps titles matching any term, newest month-folder first, then page order within a folder', () => {
    const out = selectSiblingPlans(monthFolders, { matchTerms: ['report'] })
    expect(out.map((c) => c.id)).toEqual(['2', '4', '1'])
  })
  it('caps at 5 (and honors an explicit smaller cap)', () => {
    const out = selectSiblingPlans(monthFolders, { matchTerms: ['report'], cap: 2 })
    expect(out.map((c) => c.id)).toEqual(['2', '4'])
  })
  it('returns [] when no title matches', () => {
    expect(selectSiblingPlans(monthFolders, { matchTerms: ['nonexistent'] })).toEqual([])
  })
  it('returns [] for empty matchTerms (nothing to match against)', () => {
    expect(selectSiblingPlans(monthFolders, { matchTerms: [] })).toEqual([])
  })
  it('ignores a stray lastModified field if present — month-folder name is the only sort key now', () => {
    const withStaleField = [
      { folder: { id: 'm1', title: '2026-05' }, pages: [{ id: 'old', title: 'report old', lastModified: '2099-01-01' }] },
      { folder: { id: 'm2', title: '2026-07' }, pages: [{ id: 'new', title: 'report new' }] },
    ]
    expect(selectSiblingPlans(withStaleField, { matchTerms: ['report'] }).map((c) => c.id)).toEqual(['new', 'old'])
  })
  it('sorts month folders lexicographically descending by folder title (month-name ordering)', () => {
    const out = selectSiblingPlans(monthFolders, { matchTerms: ['report', 'dashboard'] })
    // '2026-07' folder entries before '2026-06' before '2026-05'
    expect(out.map((c) => c.id)).toEqual(['2', '5', '4', '1', '3'])
  })
  it('handles an empty monthFolders array', () => {
    expect(selectSiblingPlans([], { matchTerms: ['report'] })).toEqual([])
  })
})

// Fix round 1, Finding 2: deps.listChildren is now called TWICE — once on the
// index page (returns month folders) and once per month folder (returns the
// actual plan pages) — a two-level traversal, reusing the same single-level
// primitive rather than depending on the CLI's -r/--max-depth output shape.
function twoLevelDeps({ indexPageId = '4895441192', folders, pagesByFolder, exportPage }) {
  return {
    listChildren: async (pageId) => {
      if (pageId === indexPageId) return folders
      return pagesByFolder[pageId] || []
    },
    exportPage: exportPage || (async (id, outPath) => { const { writeFileSync } = await import('node:fs'); writeFileSync(outPath, `plan ${id}`) }),
  }
}

describe('fetchSiblingPlans (I/O edge — manifest always written, never throws)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('records outcome "used" with a per-page export + manifest, from a two-level (folder -> pages) traversal', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: { m1: [{ id: '4', title: 'Report editor tree browse' }] },
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    expect(manifest.outcome).toBe('used')
    expect(manifest.count).toBe(1)
    expect(existsSync(join(outDir, '4.md'))).toBe(true)
    expect(JSON.parse(readFileSync(join(outDir, '_fetch.json'), 'utf8')).outcome).toBe('used')
    // Fix round 1, Finding 6: manifest carries selected/exported/failed[], not just count.
    expect(manifest.selected).toEqual(['4'])
    expect(manifest.exported).toEqual(['4'])
    expect(manifest.failed).toEqual([])
  })

  // Fix round 1, Finding 6: partial export failures were previously unrecorded —
  // {outcome:'used', count:2} after 3-of-5 exports failed looked identical to a
  // clean run. The manifest must name which pages failed and why.
  it('records partial export failure — outcome "used" but failed[] names the page + reason', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: {
        m1: [
          { id: 'ok1', title: 'Report editor A' },
          { id: 'bad', title: 'Report editor B' },
          { id: 'ok2', title: 'Report editor C' },
        ],
      },
      exportPage: async (id, outPath) => {
        if (id === 'bad') throw new Error('confluence export exited 1')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(outPath, `plan ${id}`)
      },
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.outcome).toBe('used')
    expect(manifest.selected.sort()).toEqual(['bad', 'ok1', 'ok2'])
    expect(manifest.exported.sort()).toEqual(['ok1', 'ok2'])
    expect(manifest.failed).toEqual([{ id: 'bad', reason: expect.stringContaining('exited 1') }])
    expect(manifest.count).toBe(2)
  })

  it('records outcome "empty" when selection is empty (month folders exist, no page matches)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: { m1: [{ id: '9', title: 'unrelated' }] },
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.outcome).toBe('empty')
    expect(existsSync(join(dir, 'context', 'sibling_plans_BCIN-8337', '_fetch.json'))).toBe(true)
  })

  it('records outcome "empty" when the index has month folders but NO plan pages one level deeper (the original bug: single-level traversal would have stopped here with no match at all)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = twoLevelDeps({ folders: [{ id: 'm1', title: '2026-06' }], pagesByFolder: {} })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.outcome).toBe('empty')
  })

  it('records outcome "unreachable" + reason when listChildren throws on the index call (never propagates)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = { listChildren: async () => { throw new Error('confluence 503') }, exportPage: async () => {} }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.outcome).toBe('unreachable')
    expect(manifest.reason).toContain('503')
  })

  // Fix round 2, Finding 4: a failed export (including a timeout mid-write)
  // can leave a truncated <id>.md behind — the spine resolver's contract says
  // "read every *.md in context/sibling_plans_<KEY>/", so partial residue
  // would be consumed as if it were a complete sibling plan. Delete the
  // partial file on failure; the failure itself stays recorded in failed[].
  it('deletes the partial <id>.md left behind by a failed export (residue never reaches the resolver)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: {
        m1: [
          { id: 'ok', title: 'Report editor A' },
          { id: 'trunc', title: 'Report editor B' },
        ],
      },
      exportPage: async (id, outPath) => {
        const { writeFileSync } = await import('node:fs')
        if (id === 'trunc') {
          writeFileSync(outPath, 'partial content cut off mid-')
          throw new Error('confluence export trunc timed out (spawnSync ETIMEDOUT)')
        }
        writeFileSync(outPath, `plan ${id}`)
      },
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })

    expect(manifest.outcome).toBe('used')
    expect(manifest.exported).toEqual(['ok'])
    expect(manifest.failed).toEqual([{ id: 'trunc', reason: expect.stringContaining('timed out') }])
    expect(existsSync(join(outDir, 'ok.md'))).toBe(true)
    expect(existsSync(join(outDir, 'trunc.md'))).toBe(false)
  })

  // Round 2, Finding 5 update: a per-folder failure no longer aborts the whole
  // traversal — it lands in failedFolders[]. When EVERY folder scan failed the
  // lane is still effectively unreachable.
  it('records outcome "unreachable" + failedFolders[] when every per-folder listChildren throws (never propagates)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = {
      listChildren: async (pageId) => {
        if (pageId === '4895441192') return [{ id: 'm1', title: '2026-06' }]
        throw new Error('confluence timeout on folder m1')
      },
      exportPage: async () => {},
    }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.outcome).toBe('unreachable')
    expect(manifest.reason).toContain('all month-folder scans failed')
    expect(manifest.failedFolders).toEqual([{ id: 'm1', title: '2026-06', reason: expect.stringContaining('folder m1') }])
  })

  // Fix round 2, Finding 5: one month-folder scan failure must not discard the
  // already-listed folders — scan the rest, record the failure per-folder.
  it('continues past a single failed month-folder scan — outcome "used" with the failure in failedFolders[]', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = {
      listChildren: async (pageId) => {
        if (pageId === '4895441192') return [{ id: 'mBad', title: '2026-07' }, { id: 'mOk', title: '2026-06' }]
        if (pageId === 'mBad') throw new Error('confluence 503 on folder mBad')
        return [{ id: '4', title: 'Report editor tree browse' }]
      },
      exportPage: async (id, outPath) => { const { writeFileSync } = await import('node:fs'); writeFileSync(outPath, `plan ${id}`) },
    }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.outcome).toBe('used')
    expect(manifest.exported).toEqual(['4'])
    expect(manifest.failedFolders).toEqual([{ id: 'mBad', title: '2026-07', reason: expect.stringContaining('503') }])
  })

  // Fix round 2, Finding 5: cap sequential per-folder shells at the newest 12
  // month folders — a years-old index must not trigger dozens of scans.
  it('scans at most the newest 12 month folders (older folders are never listed)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const folders = Array.from({ length: 15 }, (_, i) => ({ id: `m${i}`, title: `2025-${String(i + 1).padStart(2, '0')}` }))
    const scanned = []
    const deps = {
      listChildren: async (pageId) => {
        if (pageId === '4895441192') return folders
        scanned.push(pageId)
        return []
      },
      exportPage: async () => {},
    }
    await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(scanned).toHaveLength(12)
    // Newest 12 by title descending: 2025-15..2025-04 -> m14..m3; the 3 oldest never scanned.
    expect(scanned).not.toContain('m0')
    expect(scanned).not.toContain('m1')
    expect(scanned).not.toContain('m2')
    expect(scanned[0]).toBe('m14')
  })
})

// Fix round 1, Finding 5: corp-proxy hangs are a documented pattern (see
// reference_confluence_cli_hosts.md) — a hang on the real `confluence` CLI
// must never block forever; spawnSync gets an explicit timeout so a hang
// surfaces as a normal thrown error (caught -> manifest outcome 'unreachable')
// instead of wedging the whole orchestrator process. spawnSyncFn is injected
// so this is testable without actually shelling a slow/real CLI (minimum
// mocks — the true system boundary is spawnSync itself).
describe('buildDefaultDeps (I/O edge factory — timeout handling, finding 5)', () => {
  it('passes a 60s timeout to spawnSync for both listChildren and exportPage', async () => {
    const seen = []
    const spawnSyncFn = (cmd, args, opts) => { seen.push(opts); return { status: 0, stdout: '[]', stderr: '' } }
    const deps = buildDefaultDeps({ spawnSyncFn })
    await deps.listChildren('123')
    await deps.exportPage('1', '/tmp/x/1.md')
    expect(seen).toHaveLength(2)
    expect(seen.every((o) => o.timeout === 60_000)).toBe(true)
  })

  it('listChildren throws a descriptive timeout error (never hangs) when spawnSync times out', async () => {
    const spawnSyncFn = () => ({
      status: null, signal: 'SIGTERM', stdout: '', stderr: '',
      error: Object.assign(new Error('spawnSync confluence ETIMEDOUT'), { code: 'ETIMEDOUT' }),
    })
    const deps = buildDefaultDeps({ spawnSyncFn })
    await expect(deps.listChildren('123')).rejects.toThrow(/timed out/i)
  })

  it('exportPage throws a descriptive timeout error (never hangs) when spawnSync times out', async () => {
    const spawnSyncFn = () => ({
      status: null, signal: 'SIGTERM', stdout: '', stderr: '',
      error: Object.assign(new Error('spawnSync confluence ETIMEDOUT'), { code: 'ETIMEDOUT' }),
    })
    const deps = buildDefaultDeps({ spawnSyncFn })
    await expect(deps.exportPage('1', '/tmp/x/1.md')).rejects.toThrow(/timed out/i)
  })

  it('a non-timeout spawnSync error still surfaces (not swallowed as a timeout)', async () => {
    const spawnSyncFn = () => ({ status: null, stdout: '', stderr: '', error: new Error('ENOENT: confluence not found') })
    const deps = buildDefaultDeps({ spawnSyncFn })
    await expect(deps.listChildren('123')).rejects.toThrow(/confluence not found/i)
  })

  it('a non-zero exit still throws the CLI stderr as before', async () => {
    const spawnSyncFn = () => ({ status: 1, stdout: '', stderr: 'confluence: 503 Service Unavailable' })
    const deps = buildDefaultDeps({ spawnSyncFn })
    await expect(deps.listChildren('123')).rejects.toThrow(/503/)
  })
})

// Fix round 1, Finding 7: a manifest-write failure (mkdir/writeFile throwing)
// previously propagated OUT of fetchSiblingPlans entirely — the caller
// (runPhase.mjs phase 1) catches ANY throw from fetchSiblingPlans and logs a
// generic "sibling-plan fetch skipped" line, making "no siblings" and "fetch
// infra broken" indistinguishable. fetchSiblingPlans must never throw, and
// must still warn loudly when the manifest could not be persisted to disk.
describe('fetchSiblingPlans — manifest write never throws (finding 7)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('does not throw when the output directory cannot be created (a FILE sits where "context" should be a directory), and warns loudly', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    // "context" is a plain file, not a directory -> mkdir(recursive) for
    // context/sibling_plans_<KEY> fails with ENOTDIR.
    writeFileSync(join(dir, 'context'), 'not a directory')
    const deps = { listChildren: async () => [{ id: 'm1', title: '2026-06' }], exportPage: async () => {} }
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    let manifest
    let threw = null
    try {
      manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    } catch (err) {
      threw = err
    }
    expect(threw).toBeNull()
    expect(manifest).toBeDefined()
    expect(manifest.outcome).toBe('unreachable')
    expect(errorSpy).toHaveBeenCalled()
    errorSpy.mockRestore()
  })
})

// Fix round 4, Finding 2: the real confluence CLI lands the export NESTED
// (context/sibling_plans_<KEY>/<page-title>/<id>.md) while the code assumed
// flat <id>.md — the manifest's exported ids implied flat paths that did not
// exist, and the partial-cleanup rm targeted only the flat path. After a
// successful export the written <id>.md is located (one level deep) and moved
// flat, the emptied subdir removed; failed-export cleanup also removes nested
// residue.
describe('fetchSiblingPlans — nested confluence export normalization (round 4, finding 2)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  function nestedExport(subdirName) {
    return async (id, outPath) => {
      const { writeFileSync, mkdirSync: mkd } = await import('node:fs')
      const { dirname: dn, basename: bn, join: j } = await import('node:path')
      const nestedDir = j(dn(outPath), subdirName)
      mkd(nestedDir, { recursive: true })
      writeFileSync(j(nestedDir, bn(outPath)), `plan ${id}`)
    }
  }

  it('moves a nested <page-title>/<id>.md up to flat <id>.md and removes the emptied subdir', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: { m1: [{ id: '4', title: 'Report editor tree browse' }] },
      exportPage: nestedExport('F12345 Report editor tree browse'),
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })

    expect(manifest.outcome).toBe('used')
    expect(manifest.exported).toEqual(['4'])
    expect(existsSync(join(outDir, '4.md'))).toBe(true)
    expect(existsSync(join(outDir, 'F12345 Report editor tree browse'))).toBe(false)
    expect(readFileSync(join(outDir, '4.md'), 'utf8')).toBe('plan 4')
  })

  it('a flat export stays flat (normalization is a no-op)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: { m1: [{ id: '4', title: 'Report editor tree browse' }] },
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.exported).toEqual(['4'])
    expect(existsSync(join(outDir, '4.md'))).toBe(true)
  })

  it('failed-export cleanup removes NESTED partial residue too (not just the flat path)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: { m1: [{ id: 'trunc', title: 'Report editor B' }] },
      exportPage: async (id, outPath) => {
        const { writeFileSync, mkdirSync: mkd } = await import('node:fs')
        const { dirname: dn, basename: bn, join: j } = await import('node:path')
        const nestedDir = j(dn(outPath), 'F99999 Report editor B')
        mkd(nestedDir, { recursive: true })
        writeFileSync(j(nestedDir, bn(outPath)), 'partial cut off mid-')
        throw new Error('confluence export trunc timed out (spawnSync ETIMEDOUT)')
      },
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })

    expect(manifest.outcome).toBe('unreachable')
    expect(manifest.failed).toEqual([{ id: 'trunc', reason: expect.stringContaining('timed out') }])
    expect(existsSync(join(outDir, 'trunc.md'))).toBe(false)
    expect(existsSync(join(outDir, 'F99999 Report editor B', 'trunc.md'))).toBe(false)
    expect(existsSync(join(outDir, 'F99999 Report editor B'))).toBe(false)
  })

  it('an export that reports success but writes NOTHING is recorded as failed, not exported', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: { m1: [{ id: 'ghost', title: 'Report editor C' }] },
      exportPage: async () => {},
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(manifest.exported).toEqual([])
    expect(manifest.failed).toEqual([{ id: 'ghost', reason: expect.stringMatching(/no .*\.md/i) }])
  })
})

// Fix round 1, Finding 9: phase 1 re-runs on every --resume cycle (e.g. after
// a HALT_UX_PREFLIGHT or HALT_ROUTING_UNCONFIRMED elsewhere in the same run),
// which previously re-ran the ENTIRE sibling fetch (re-shelling confluence,
// re-exporting the same pages) each time. A manifest already on disk means
// phase 1 already ran for this run dir — skip re-fetching unless explicitly
// forced.
describe('fetchSiblingPlans — idempotent across --resume cycles (finding 9)', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('does not call listChildren/exportPage again when a manifest already exists for this run', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    const priorManifest = { outcome: 'used', filter: ['report'], selected: ['4'], exported: ['4'], failed: [], count: 1 }
    mkdirSync(outDir, { recursive: true })
    writeFileSync(join(outDir, '_fetch.json'), JSON.stringify(priorManifest, null, 2))

    let calls = 0
    const deps = { listChildren: async () => { calls += 1; return [] }, exportPage: async () => { calls += 1 } }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })

    expect(calls).toBe(0)
    expect(manifest).toEqual(priorManifest)
  })

  it('re-fetches when FQPO_FORCE_SIBLING_FETCH=1 is set even though a manifest already exists', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    mkdirSync(outDir, { recursive: true })
    writeFileSync(join(outDir, '_fetch.json'), JSON.stringify({ outcome: 'empty', filter: [], selected: [], exported: [], failed: [], count: 0 }))

    let listCalls = 0
    const deps = {
      listChildren: async (pageId) => {
        listCalls += 1
        if (pageId === '4895441192') return [{ id: 'm1', title: '2026-06' }]
        return [{ id: '4', title: 'Report editor tree browse' }]
      },
      exportPage: async (id, outPath) => writeFileSync(outPath, `plan ${id}`),
    }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps, env: { FQPO_FORCE_SIBLING_FETCH: '1' } })

    expect(listCalls).toBeGreaterThan(0)
    expect(manifest.outcome).toBe('used')
  })

  it('re-fetches when no manifest exists yet (the ordinary first-run case)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    let calls = 0
    const deps = { listChildren: async () => { calls += 1; return [] }, exportPage: async () => {} }
    await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })
    expect(calls).toBeGreaterThan(0)
  })

  // Fix round 2, Finding 3: an 'unreachable' manifest is a TRANSIENT failure
  // record, not a completed fetch — skipping on it made one confluence outage
  // permanently sticky for the whole run dir. Only 'used'/'empty' (genuinely
  // completed fetches) skip; 'unreachable' retries on the next invocation.
  it("retries (does NOT skip) when the existing manifest outcome is 'unreachable'", async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    mkdirSync(outDir, { recursive: true })
    writeFileSync(join(outDir, '_fetch.json'), JSON.stringify({ outcome: 'unreachable', reason: 'confluence 503', filter: ['report'], selected: [], exported: [], failed: [], count: 0 }))

    const deps = twoLevelDeps({
      folders: [{ id: 'm1', title: '2026-06' }],
      pagesByFolder: { m1: [{ id: '4', title: 'Report editor tree browse' }] },
    })
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })

    expect(manifest.outcome).toBe('used')
    expect(manifest.exported).toEqual(['4'])
    // The retried outcome also lands on disk, replacing the stale 'unreachable'.
    expect(JSON.parse(readFileSync(join(outDir, '_fetch.json'), 'utf8')).outcome).toBe('used')
  })

  it("still skips on an existing 'empty' manifest (a completed fetch, not a failure)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'sib-'))
    const outDir = join(dir, 'context', 'sibling_plans_BCIN-8337')
    mkdirSync(outDir, { recursive: true })
    const priorManifest = { outcome: 'empty', filter: ['report'], selected: [], exported: [], failed: [], count: 0 }
    writeFileSync(join(outDir, '_fetch.json'), JSON.stringify(priorManifest))

    let calls = 0
    const deps = { listChildren: async () => { calls += 1; return [] }, exportPage: async () => {} }
    const manifest = await fetchSiblingPlans({ featureId: 'BCIN-8337', runDir: dir, matchTerms: ['report'], deps })

    expect(calls).toBe(0)
    expect(manifest).toEqual(priorManifest)
  })
})

// Fix round 2, Finding 5 (pure): newest-first month-folder selection, capped.
describe('newestMonthFolders (pure)', () => {
  it('sorts by folder title descending and caps at 12 by default', () => {
    const folders = Array.from({ length: 15 }, (_, i) => ({ id: `m${i}`, title: `2025-${String(i + 1).padStart(2, '0')}` }))
    const out = newestMonthFolders(folders)
    expect(out).toHaveLength(12)
    expect(out[0].id).toBe('m14')
    expect(out.map((f) => f.id)).not.toContain('m0')
  })
  it('honors an explicit smaller cap and tolerates non-array input', () => {
    const folders = [{ id: 'a', title: '2026-01' }, { id: 'b', title: '2026-02' }]
    expect(newestMonthFolders(folders, 1).map((f) => f.id)).toEqual(['b'])
    expect(newestMonthFolders(null)).toEqual([])
  })
  it('does not mutate the input array order', () => {
    const folders = [{ id: 'a', title: '2026-01' }, { id: 'b', title: '2026-02' }]
    newestMonthFolders(folders)
    expect(folders.map((f) => f.id)).toEqual(['a', 'b'])
  })
})
