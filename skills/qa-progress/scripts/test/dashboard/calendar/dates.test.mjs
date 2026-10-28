import { expect, it } from 'vitest'
import * as query from '../../../lib/dashboard/query.mjs'

it('defaults to the injected Shanghai day and maps inclusive dates to half-open instants', () => {
  expect(query.shanghaiToday).toBeTypeOf('function')
  expect(query.shanghaiToday(new Date('2026-10-27T23:30:00Z'))).toBe('2026-10-28')
  expect(query.calendarRange('2026-10-27', '2026-10-27')).toEqual({
    startDate: '2026-10-27',
    endDate: '2026-10-27',
    start: '2026-10-26T16:00:00.000Z',
    end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)',
    timeZone: 'Asia/Shanghai',
    days: ['2026-10-27'],
  })
})

it('round-trips independent date pairs and visibility while ignoring retired query options', () => {
  const now = new Date('2026-10-27T23:30:00Z')
  const params = new URLSearchParams({
    start: '2026-10-25',
    syncStart: '2026-10-01',
    syncEnd: '2026-10-26',
    area: 'rtt,rca',
    metric: 'rtt-outcomes',
    period: 'month',
    date: '2000-01-01',
    variant: 'prototype-b',
  })

  expect(query.parseCalendarState).toBeTypeOf('function')
  const state = query.parseCalendarState(params, now)
  expect(state).toEqual({
    start: '2026-10-25',
    end: '2026-10-28',
    syncStart: '2026-10-01',
    syncEnd: '2026-10-26',
    areas: ['rtt', 'rca'],
    metrics: ['rtt-outcomes'],
  })
  expect(query.parseCalendarState(query.calendarStateQuery(state), now)).toEqual(state)
  expect(query.calendarStateQuery(state).has('period')).toBe(false)
})

it('rejects impossible, non-leap, and reversed calendar ranges', () => {
  expect(() => query.calendarRange('2026-02-29', '2026-03-01')).toThrow('INVALID_CALENDAR_DATE')
  expect(() => query.calendarRange('2026-10-28', '2026-10-27')).toThrow('REVERSED_CALENDAR_RANGE')
  expect(query.calendarRange('2028-02-29', '2028-02-29').days).toEqual(['2028-02-29'])
})
