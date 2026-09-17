import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadCase, loadCases, loadInvestigationFamily, loadTestMatrix } from '../../../../static/api.js'
import {
  loadCaseQueue, loadSelectedCase, selectInvestigationCase,
} from '../../../../static/investigation/events.mjs'
import { initialInvestigationState } from '../../../../static/investigation/state.mjs'

afterEach(() => {
  vi.unstubAllGlobals()
})

const CONTEXT = Object.freeze({
  snapshotId: 'snap-s34',
  reviewRevision: 2,
  lineageRevision: 'b'.repeat(64),
  featureRelease: null,
  bundleVersion: null,
  caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})

const queueBody = {
  schemaVersion: 'customer-defect-trends-case-queue/v1',
  context: CONTEXT,
  scope: { kind: 'report-build', reportBuild: '25.12' },
  rows: [
    { caseKey: 'BCIN-6936', summary: 'first', reportBuild: '25.12', source: null, caseRevision: 'a'.repeat(64) },
    { caseKey: 'BCDA-9507', summary: 'second', reportBuild: '25.12', source: null, caseRevision: 'c'.repeat(64) },
  ],
  count: 2,
}

const packet = (caseKey) => ({
  schemaVersion: 'customer-defect-trends-case/v1',
  caseKey,
  context: { ...CONTEXT, caseRevision: caseKey === 'BCIN-6936' ? 'a'.repeat(64) : 'c'.repeat(64) },
  complaint: { summary: `${caseKey} body`, reportBuild: '25.12' },
  nodes: [],
})

const ctxOf = (state) => {
  let current = state
  let generations = { caseQueue: 0, caseDetail: 0 }
  return {
    getState: () => current,
    setState: (next) => { current = next },
    paint: () => {},
    bump: (key) => { generations = { ...generations, [key]: generations[key] + 1 }; return generations[key] },
    generation: (key) => generations[key],
    goTo: vi.fn(),
  }
}

const pinnedCtx = () => ctxOf({
  view: 'investigation', selectedCase: 'BCIN-6936', originContext: CONTEXT,
  investigation: {
    ...initialInvestigationState(), queue: queueBody.rows, queueContext: CONTEXT,
    packet: packet('BCIN-6936'), displayedCaseKey: 'BCIN-6936',
  },
})

const rejectCase = () => vi.stubGlobal('fetch', vi.fn(async () => new Response(
  JSON.stringify({ error: 'case_materialization_corrupt' }),
  { status: 503, statusText: 'Service Unavailable' },
)))

describe('investigation case API', () => {
  it('customer key opens a dossier without familyId', async () => {
    const paths = []
    vi.stubGlobal('fetch', vi.fn(async (path) => {
      paths.push(path)
      const body = path.startsWith('/api/cases/') ? packet('BCIN-6936') : queueBody
      return new Response(JSON.stringify(body), { status: 200, statusText: 'OK' })
    }))
    const list = await loadCases({ reportBuild: '25.12', context: CONTEXT })
    const detail = await loadCase('BCIN-6936', {
      context: { ...CONTEXT, caseRevision: 'a'.repeat(64) },
    })
    expect(list.body.rows.every((row) => Object.hasOwn(row, 'caseKey'))).toBe(true)
    expect(list.body.rows.some((row) => Object.hasOwn(row, 'key'))).toBe(false)
    expect(detail.body.caseKey).toBe('BCIN-6936')
    expect(detail.body).not.toHaveProperty('familyId')
    expect(paths[0]).toMatch(/^\/api\/cases\?/)
    expect(paths[0]).toContain('reportBuild=25.12')
    expect(paths[0]).toContain('context=')
    expect(paths[1]).toMatch(/^\/api\/cases\/BCIN-6936\?/)
    expect(paths.join('\n')).not.toMatch(/\/api\/investigation\//)
    const family = loadInvestigationFamily.toString()
    expect(family).toMatch(/\/api\/investigation\//)
  })

  it('superseded case response cannot overwrite selected ticket', async () => {
    let releaseFirst
    const first = new Promise((resolve) => { releaseFirst = resolve })
    vi.stubGlobal('fetch', vi.fn(async (path) => {
      if (path.includes('BCIN-6936')) {
        await first
        return new Response(JSON.stringify(packet('BCIN-6936')), { status: 200, statusText: 'OK' })
      }
      return new Response(JSON.stringify(packet('BCDA-9507')), { status: 200, statusText: 'OK' })
    }))
    const ctx = ctxOf({
      view: 'investigation',
      selectedCase: 'BCIN-6936',
      originContext: CONTEXT,
      investigation: {
        ...initialInvestigationState(),
        queue: queueBody.rows,
        queueContext: CONTEXT,
      },
    })
    const late = loadSelectedCase(ctx)
    ctx.setState({ ...ctx.getState(), selectedCase: 'BCDA-9507' })
    const current = await loadSelectedCase(ctx)
    expect(current.body.caseKey).toBe('BCDA-9507')
    releaseFirst()
    const ignored = await late
    expect(ignored).toMatchObject({ stale: true })
    expect(ctx.getState().investigation.displayedCaseKey).toBe('BCDA-9507')
    expect(ctx.getState().investigation.packet.caseKey).toBe('BCDA-9507')
  })

  it('current case read failure retains explicit stale identity', async () => {
    const ctx = pinnedCtx()
    rejectCase()
    await loadSelectedCase(ctx)
    const investigation = ctx.getState().investigation
    expect(investigation.displayedCaseKey).toBe('BCIN-6936')
    expect(investigation.packet.caseKey).toBe('BCIN-6936')
    expect(investigation.stale).toBe(true)
    expect(investigation.detailStatus.kind).toBe('unavailable')
  })

  it('direct investigation reload resolves queue and selected case without origin filters', async () => {
    const paths = []
    vi.stubGlobal('fetch', vi.fn(async (path) => {
      paths.push(path)
      if (path.startsWith('/api/cases/')) {
        return new Response(JSON.stringify(packet('BCIN-6936')), { status: 200, statusText: 'OK' })
      }
      return new Response(JSON.stringify(queueBody), { status: 200, statusText: 'OK' })
    }))
    const ctx = ctxOf({
      view: 'investigation',
      reportBuild: '25.12',
      selectedCase: null,
      origin: null,
      sourceRelease: null,
      originContext: CONTEXT,
      investigation: initialInvestigationState(),
    })
    await loadCaseQueue(ctx)
    expect(paths[0]).toMatch(/^\/api\/cases\?/)
    expect(paths[0]).not.toMatch(/bucket=|sourceRelease=/)
    expect(ctx.getState().selectedCase).toBe('BCIN-6936')
    expect(ctx.getState().investigation.queue.map((row) => row.caseKey)).toEqual([
      'BCIN-6936', 'BCDA-9507',
    ])
    expect(paths.some((path) => path.startsWith('/api/cases/BCIN-6936'))).toBe(true)
    expect(ctx.getState().investigation.packet?.caseKey).toBe('BCIN-6936')
    expect(ctx.getState().investigation.packet?.complaint?.summary).toContain('BCIN-6936')
  })

  it('same-case user reselect still loads case detail', async () => {
    const ctx = pinnedCtx()
    rejectCase()
    await selectInvestigationCase(ctx, 'BCIN-6936')
    const investigation = ctx.getState().investigation
    expect(investigation.displayedCaseKey).toBe('BCIN-6936')
    expect(investigation.packet.caseKey).toBe('BCIN-6936')
    expect(investigation.stale).toBe(true)
    expect(investigation.detailStatus.kind).toBe('unavailable')
    expect(ctx.getState().selectedCase).toBe('BCIN-6936')
    expect(ctx.goTo).not.toHaveBeenCalled()
  })

  it('loadTestMatrix pins release context and never uses familyId', async () => {
    const paths = []
    vi.stubGlobal('fetch', vi.fn(async (path) => {
      paths.push(path)
      return new Response(JSON.stringify({
        schemaVersion: 'customer-defect-trends-test-matrix/v1',
        context: { ...CONTEXT, featureRelease: '25.11', bundleVersion: 'bundle-a' },
        caseRefs: [],
        matrix: { cells: [{ cellId: 'cell-a' }] },
      }), { status: 200, statusText: 'OK' })
    }))
    const result = await loadTestMatrix({
      release: '25.11',
      context: { ...CONTEXT, featureRelease: '25.11', bundleVersion: 'bundle-a' },
    })
    expect(result.body.schemaVersion).toBe('customer-defect-trends-test-matrix/v1')
    expect(paths[0]).toMatch(/^\/api\/test-matrix\?/)
    expect(paths[0]).toContain('release=25.11')
    expect(paths[0]).toContain('context=')
    expect(paths[0]).not.toMatch(/familyId/)
  })
})

describe('isolatedCaptureShouldAttach', () => {
  const load = () => import('../recovery/stage3-capture-helpers.mjs')
  const isolated = { mode: 'candidate-isolated', targetUrl: 'http://127.0.0.1:45111/' }
  it('attaches when candidate-isolated target already returns HTTP 200', async () => {
    const { isolatedCaptureShouldAttach } = await load()
    expect(await isolatedCaptureShouldAttach({
      ...isolated, fetchImpl: async () => ({ status: 200 }),
    })).toBe(true)
  })
  it('falls back to a fixture server when candidate-isolated fetch fails', async () => {
    const { isolatedCaptureShouldAttach } = await load()
    expect(await isolatedCaptureShouldAttach({
      ...isolated, fetchImpl: async () => { throw new Error('ECONNREFUSED') },
    })).toBe(false)
  })
})
