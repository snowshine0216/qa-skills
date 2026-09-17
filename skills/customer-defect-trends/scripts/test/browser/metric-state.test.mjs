import { describe, expect, it } from 'vitest'
import {
  beginMetricRequest, invalidateMetricRequest, resolveMetricRequest,
} from '../../../static/metrics/detail-state.mjs'
import { initialState } from '../../../static/state.mjs'

const pin = (release, bundleVersion = `bundle-${release}`) => ({
  metricId: 'test-customer-defect-ratio',
  release,
  bundleVersion,
})

const bodyFor = (release) => ({
  metricId: 'test-customer-defect-ratio',
  membership: { numeratorIds: [`${release}-n1`], denominatorIds: [`${release}-d1`] },
  pin: pin(release),
})

const generationOf = (state) => state.metricDetail.generation
const membersOf = (state) => state.drawer.metric?.membership?.numeratorIds ?? []

describe('metric request generations', () => {
  it('late metric response cannot replace the selected release drawer', () => {
    const start = { ...initialState(), featureRelease: '25.12' }
    const open1212 = beginMetricRequest(start, pin('25.12'))
    expect(open1212.metricDetail.status).toBe('loading')
    expect(open1212.drawer.open).toBe(true)
    expect(open1212.featureRelease).toBe('25.12')

    const selected1111 = beginMetricRequest(
      invalidateMetricRequest({ ...open1212, featureRelease: '25.11' }),
      pin('25.11'),
    )
    expect(selected1111.featureRelease).toBe('25.11')
    expect(generationOf(selected1111)).toBeGreaterThan(generationOf(open1212))

    const stale1212 = resolveMetricRequest(selected1111, {
      generation: generationOf(open1212),
      pin: pin('25.12'),
      body: bodyFor('25.12'),
    })
    expect(stale1212).toBe(selected1111)
    expect(membersOf(stale1212)).toEqual([])
    expect(stale1212.featureRelease).toBe('25.11')

    const ready1111 = resolveMetricRequest(selected1111, {
      generation: generationOf(selected1111),
      pin: pin('25.11'),
      body: bodyFor('25.11'),
    })
    expect(ready1111.metricDetail.status).toBe('ready')
    expect(ready1111.featureRelease).toBe('25.11')
    expect(membersOf(ready1111)).toEqual(['25.11-n1'])

    const failed = resolveMetricRequest(beginMetricRequest(start, pin('25.12')), {
      generation: generationOf(open1212),
      pin: pin('25.12'),
      error: new Error('bundle unavailable'),
    })
    expect(failed.metricDetail.status).toBe('error')
    expect(failed.metricDetail.error).toBe('bundle unavailable')
    expect(failed.featureRelease).toBe('25.12')
    expect(failed.drawer.open).toBe(true)
    expect(failed.drawer.metric.reason).toBe('bundle unavailable')

    const closed = invalidateMetricRequest(open1212)
    expect(closed.drawer.open).toBe(false)
    expect(closed.metricDetail.status).toBe('closed')
    const afterClose = resolveMetricRequest(closed, {
      generation: generationOf(open1212),
      pin: pin('25.12'),
      body: bodyFor('25.12'),
    })
    expect(afterClose.drawer.open).toBe(false)
    expect(afterClose.metricDetail.status).toBe('closed')

    const reopened = beginMetricRequest(closed, pin('25.12'))
    const lateClosed = resolveMetricRequest(reopened, {
      generation: generationOf(open1212),
      pin: pin('25.12'),
      body: { ...bodyFor('25.12'), membership: { numeratorIds: ['stale'], denominatorIds: [] } },
    })
    expect(lateClosed).toBe(reopened)
    expect(lateClosed.metricDetail.status).toBe('loading')
    const readyAgain = resolveMetricRequest(reopened, {
      generation: generationOf(reopened),
      pin: pin('25.12'),
      body: bodyFor('25.12'),
    })
    expect(membersOf(readyAgain)).toEqual(['25.12-n1'])
    expect(readyAgain.metricDetail.pin).toEqual(pin('25.12'))
  })
})
