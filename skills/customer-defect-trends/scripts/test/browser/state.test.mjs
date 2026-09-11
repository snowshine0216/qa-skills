import { describe, expect, it } from 'vitest'
import {
  clickFromMark, clickFromTrend, closeDrawer, initialState, openBucket, openFinding,
  openMembers, openPrevention, withChartTab, trendFocusTarget, withDrawerView, withFeatureRelease,
  withReleaseTypes, withSplit, withTooltip, withVolumeMetrics, formatDays,
} from '../../../static/state.mjs'

const click = { kind: 'volume', defectRelease: 'Never' }
const rows = [{ key: 'BCFR-C0001' }]
const customers = [{ slug: 'acme fixture co', label: 'Acme Fixture Co', count: 1 }]

describe('manager drawer state', () => {
  it('formats every numeric day value to exactly one decimal place', () => {
    expect(formatDays(20)).toBe('20.0')
    expect(formatDays(20.04)).toBe('20.0')
    expect(formatDays(20.06)).toBe('20.1')
    expect(formatDays(null)).toBe('—')
  })

  it('starts with customer ranking collapsed, volume tab, all types, both volume metrics, and no tooltip', () => {
    expect(initialState().expanded).toMatchObject({
      deliverySurface: false,
      capability: false,
      customer: false,
    })
    expect(initialState().drawer.view).toBe('keys')
    expect(initialState().chartTab).toBe('volume')
    expect(initialState().releaseTypes).toEqual(['all', 'escalated', 'regression'])
    expect(initialState().volumeMetrics).toEqual(['generated', 'fixed'])
    expect(initialState().tooltip).toBeNull()
    expect(initialState().featureRelease).toBeNull()
  })

  it('sets featureRelease immutably', () => {
    const start = initialState()
    const next = withFeatureRelease(start, '25.12')
    expect(next.featureRelease).toBe('25.12')
    expect(start.featureRelease).toBeNull()
    expect(withFeatureRelease(next, '25.12')).toBe(next)
  })

  it('toggles release types immutably and refuses to clear the last type', () => {
    const open = withTooltip(initialState(), { i: 0, series: 'generated-all' })
    const dropped = withReleaseTypes(open, 'all')
    expect(dropped.releaseTypes).toEqual(['escalated', 'regression'])
    expect(dropped.tooltip).toBeNull()
    expect(open.releaseTypes).toEqual(['all', 'escalated', 'regression'])
    const onlyEscalated = withReleaseTypes(withReleaseTypes(dropped, 'regression'), 'escalated')
    expect(onlyEscalated).toBe(withReleaseTypes(onlyEscalated, 'escalated'))
    expect(onlyEscalated.releaseTypes).toEqual(['escalated'])
    const restored = withReleaseTypes(dropped, 'all')
    expect(restored.releaseTypes).toEqual(['all', 'escalated', 'regression'])
  })

  it('toggles volume metrics immutably and refuses to clear the last metric', () => {
    const next = withVolumeMetrics(initialState(), 'fixed')
    expect(next.volumeMetrics).toEqual(['generated'])
    expect(withVolumeMetrics(next, 'generated')).toBe(next)
    expect(withVolumeMetrics(next, 'fixed').volumeMetrics).toEqual(['generated', 'fixed'])
  })

  it('updates chartTab immutably and clears the tooltip', () => {
    const open = withTooltip(initialState(), { i: 2, series: 'yes' })
    const next = withChartTab(open, 'lead')
    expect(next.chartTab).toBe('lead')
    expect(next.tooltip).toBeNull()
    expect(open.chartTab).toBe('volume')
    expect(open.tooltip).toEqual({ i: 2, series: 'yes' })
  })

  it('stores a tooltip and toggling the same point can clear it', () => {
    const point = { i: 1, series: 'med' }
    const open = withTooltip(initialState(), point)
    expect(open.tooltip).toEqual(point)
    expect(withTooltip(open, null).tooltip).toBeNull()
    expect(initialState().tooltip).toBeNull()
  })

  it('clears the tooltip when the split changes', () => {
    const open = withTooltip(initialState(), { i: 0, series: 'yes' })
    const next = withSplit(open, 'regression')
    expect(next.split).toBe('regression')
    expect(next.tooltip).toBeNull()
    expect(open.split).toBe('escalated')
  })

  it('keeps rca side=all on the click payload', () => {
    expect(clickFromMark({ kind: 'rca', rcaClass: 'missed-test', side: 'all' }, 'escalated')).toEqual({
      kind: 'rca',
      split: 'escalated',
      side: 'all',
      rcaClass: 'missed-test',
    })
  })

  it('forces customer ranking clicks onto the done split', () => {
    expect(clickFromMark({
      kind: 'rank',
      overlay: 'customer',
      slug: 'acme fixture co',
      side: 'yes',
    }, 'escalated')).toEqual({
      kind: 'rank',
      split: 'done',
      side: 'yes',
      overlay: 'customer',
      slug: 'acme fixture co',
    })
  })

  it('keeps delivery-surface ranking clicks on the page split', () => {
    expect(clickFromMark({
      kind: 'rank',
      overlay: 'deliverySurface',
      slug: 'Library-Report',
      side: 'no',
    }, 'escalated')).toEqual({
      kind: 'rank',
      split: 'escalated',
      side: 'no',
      overlay: 'deliverySurface',
      slug: 'Library-Report',
    })
  })

  it('maps calendar marks by type and ignores the page split', () => {
    const release = '26.07'
    expect(clickFromMark({ kind: 'volume', release, type: 'all' }, 'escalated')).toEqual({
      kind: 'volume', defectRelease: release,
    })
    expect(clickFromMark({ kind: 'generated', release, type: 'all' }, 'regression')).toEqual({
      kind: 'generated', defectRelease: release,
    })
    expect(clickFromMark({ kind: 'volume', release, type: 'escalated' }, 'regression')).toEqual({
      kind: 'volume', defectRelease: release, split: 'escalated', side: 'yes',
    })
    expect(clickFromMark({ kind: 'leadTime', release, type: 'regression' }, 'escalated')).toEqual({
      kind: 'leadTime', defectRelease: release, split: 'regression', side: 'yes',
    })
  })

  it('maps every trend series to its matching release bucket', () => {
    const release = '26.07'
    expect(clickFromTrend({ kind: 'generated', release, type: 'all' })).toEqual({
      kind: 'generated', defectRelease: release,
    })
    expect(clickFromTrend({ kind: 'volume', release, type: 'all' })).toEqual({
      kind: 'volume', defectRelease: release,
    })
    expect(clickFromTrend({
      kind: 'generated', release, type: 'escalated', split: 'escalated', side: 'yes',
    })).toEqual({
      kind: 'generated', defectRelease: release, split: 'escalated', side: 'yes',
    })
    expect(clickFromTrend({
      kind: 'leadTime', release, type: 'regression',
    })).toEqual({
      kind: 'leadTime', defectRelease: release, split: 'regression', side: 'yes',
    })
  })

  it('preserves an immutable trend focus target while its bucket drawer is open', () => {
    const dataset = { series: 'generated', release: '25.07', trendPoint: '11' }
    const target = trendFocusTarget(dataset)
    const open = openBucket(initialState(), click, rows, customers, null, target)
    expect(target).toEqual({ series: 'generated', release: '25.07', point: 11 })
    expect(open.drawer.returnFocus).toEqual(target)
    expect(openBucket(open, click, rows).drawer.returnFocus).toEqual(target)
    expect(closeDrawer(open).drawer.returnFocus).toBeNull()
    expect(dataset).toEqual({ series: 'generated', release: '25.07', trendPoint: '11' })
  })

  it('stores bucket customers and resets the view to keys', () => {
    const open = openBucket(initialState(), click, rows, customers, 'index-missing')
    expect(open.drawer).toMatchObject({
      open: true,
      click,
      rows,
      customers,
      reason: 'index-missing',
      issue: null,
      view: 'keys',
    })
    const switched = withDrawerView(open, 'customers')
    expect(switched.drawer.view).toBe('customers')
    const reopened = openBucket(switched, click, rows, customers)
    expect(reopened.drawer.view).toBe('keys')
    expect(closeDrawer(reopened).drawer).toMatchObject({
      open: false,
      customers: [],
      view: 'keys',
      issue: null,
      returnFocus: null,
    })
  })

  it('opens members and finding drawers without mutating the prior state', () => {
    const start = initialState()
    const metric = {
      metricId: 'test-customer-defect-ratio',
      membership: { numeratorIds: ['fam-t1'], denominatorIds: ['fam-c1'] },
    }
    const members = openMembers(start, metric)
    expect(members.drawer).toMatchObject({
      open: true,
      kind: 'members',
      metric,
      issue: null,
    })
    expect(start.drawer.kind).toBeNull()
    const finding = { familyId: 'fam-width', claimKind: 'association' }
    const opened = openFinding(start, finding)
    expect(opened.drawer).toMatchObject({
      open: true,
      kind: 'finding',
      finding,
    })
    expect(start.drawer.open).toBe(false)
    expect(closeDrawer(members).drawer.kind).toBeNull()
    const prevention = { actionId: 'prev-active', recommendation: { decision: 'wait-for-evidence' } }
    const openedPrevention = openPrevention(start, prevention)
    expect(openedPrevention.drawer).toMatchObject({
      open: true,
      kind: 'prevention',
      prevention,
    })
    expect(start.drawer.kind).toBeNull()
    expect(closeDrawer(openedPrevention).drawer.prevention).toBeNull()
  })
})

