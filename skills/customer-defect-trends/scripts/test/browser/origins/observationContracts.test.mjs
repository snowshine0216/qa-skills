import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadOrigins } from '../../../../static/origins/events.mjs'
import {
  observationDestination, renderSourceObservations,
} from '../../../../static/origins/observations.mjs'

const CONTEXT = Object.freeze({
  snapshotId: 'snap-bound', reviewRevision: 4, lineageRevision: 'lineage-bound',
  featureRelease: null, bundleVersion: null, caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})

const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
})

afterEach(() => vi.unstubAllGlobals())

describe('source observation navigation contracts', () => {
  it('carries exact bound context and unknown report-build through a click destination', () => {
    const html = renderSourceObservations([{
      id: 'source-observation:unknown:source-release-unknown', status: 'supported-observation',
      context: CONTEXT,
      scope: {
        kind: 'report-build', reportBuild: null, reportBuildState: 'unknown',
        origin: 'source-release-unknown', populationIds: ['BCIN-1'],
      },
      contributorIds: ['BCIN-1'], limitations: [], total: 1,
    }])
    expect(html).toContain('data-observation-context=')
    const attrs = {
      'data-observation-origin': 'source-release-unknown',
      'data-observation-report-build': 'unknown',
      'data-observation-context': JSON.stringify(CONTEXT),
    }
    const node = { getAttribute: (name) => attrs[name] ?? null }
    const destination = observationDestination({ closest: () => node })
    expect(destination).toEqual({
      view: 'origins', origin: 'source-release-unknown', sourceRelease: null,
      reportBuild: 'unknown', originContext: CONTEXT,
    })
  })

  it('retains sanitized ids but limits navigation when context is missing', () => {
    const html = renderSourceObservations([{
      id: 'source-observation:25.12:earlier-release', status: 'supported-observation',
      scope: { kind: 'report-build', reportBuild: '25.12', origin: 'earlier-release' },
      contributorIds: ['BCIN-1'], limitations: ['origin-context-unavailable'], total: 1,
    }])
    expect(html).toContain('BCIN-1')
    const node = { getAttribute: (name) => (name === 'data-observation-origin' ? 'earlier-release' : null) }
    expect(observationDestination({ closest: () => node }))
      .toEqual({ limited: true })
  })
})

describe('origin observation request generations', () => {
  it.each([['success'], ['failure']])('a superseded observation %s cannot mutate current state', async (outcome) => {
    const oldOrigins = deferred()
    let originCalls = 0
    vi.stubGlobal('fetch', vi.fn(async (path) => {
      if (String(path).startsWith('/api/origins')) {
        originCalls += 1
        if (originCalls === 1) return oldOrigins.promise
        const reportBuild = new URL(String(path), 'http://local').searchParams.get('reportBuild')
        return jsonResponse({
          context: { ...CONTEXT, lineageRevision: reportBuild }, scope: { reportBuild },
          sourceObservations: [{ id: 'new-observation' }],
        })
      }
      throw new Error(`unexpected request ${path}`)
    }))
    let state = { reportBuild: '25.12', invalidSelection: null }
    let origins = null
    let observations = []
    let generation = 0
    const ctx = {
      getState: () => state, setState: (next) => { state = next }, paint: vi.fn(),
      bump: () => ++generation, generation: () => generation,
      getOrigins: () => origins, setOrigins: (next) => { origins = next },
      setSourceObservations: (next) => { observations = next },
    }
    const old = loadOrigins(ctx)
    await vi.waitFor(() => expect(originCalls).toBe(1))
    state = { ...state, reportBuild: 'unknown' }
    await loadOrigins(ctx)
    expect(observations).toEqual([{ id: 'new-observation' }])
    oldOrigins.resolve(outcome === 'success'
      ? jsonResponse({
          context: { ...CONTEXT, lineageRevision: '25.12' }, scope: { reportBuild: '25.12' },
          sourceObservations: [{ id: 'old-observation' }],
        })
      : jsonResponse({ error: 'old-failure' }, 503))
    await old
    expect(observations).toEqual([{ id: 'new-observation' }])
  })
})
