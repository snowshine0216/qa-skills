import { shanghaiToday } from './dates.mjs'

const defaultAreas = ['rtt', 'script-fix', 'rca', 'feature-testing']
const defaultMetrics = ['rtt-outcomes']

function selection(params, key, fallback) {
  if (!params.has(key)) return fallback
  return params.get(key).split(',').filter(Boolean)
}

export function parseCalendarState(params, now = new Date()) {
  const today = shanghaiToday(now)
  return {
    start: params.get('start') ?? today,
    end: params.get('end') ?? today,
    syncStart: params.get('syncStart') ?? today,
    syncEnd: params.get('syncEnd') ?? today,
    areas: selection(params, 'area', defaultAreas),
    metrics: selection(params, 'metric', defaultMetrics),
  }
}

export function calendarStateQuery(state) {
  return new URLSearchParams({
    start: state.start,
    end: state.end,
    syncStart: state.syncStart,
    syncEnd: state.syncEnd,
    area: state.areas.join(','),
    metric: state.metrics.join(','),
  })
}
