'use strict'
{
const areaDefaults = ['rtt', 'script-fix', 'rca', 'feature-testing']
const metricDefaults = ['candidate-quality', 'issue-attribution', 'feature-execution', 'rtt-outcomes', 'script-outcomes', 'pr-measures', 'rca-membership', 'rca-stages']

function today(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

const values = (query, key, fallback) => query.has(key) ? query.get(key).split(',').filter(Boolean) : fallback

function read(search, now = new Date()) {
  const query = new URLSearchParams(search)
  const fallback = today(now)
  return { start: query.get('start') ?? fallback, end: query.get('end') ?? fallback,
    syncStart: query.get('syncStart') ?? fallback, syncEnd: query.get('syncEnd') ?? fallback,
    areas: values(query, 'area', areaDefaults), metrics: values(query, 'metric', metricDefaults) }
}

function query(state) {
  return new URLSearchParams({ start: state.start, end: state.end,
    syncStart: state.syncStart, syncEnd: state.syncEnd,
    area: state.areas.join(','), metric: state.metrics.join(',') })
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value
}

function validate(start, end, name) {
  if (!validDate(start) || !validDate(end)) return `${name} dates must be valid calendar dates.`
  if (start <= end) return null
  return name === 'View' ? 'Start must be on or before End.' : 'Sync start must be on or before Sync end.'
}

function selected(document, name) {
  return [...document.querySelectorAll(`[name="${name}"]:checked`)].map(input => input.value)
}

function fromDocument(document) {
  return { start: document.getElementById('start').value, end: document.getElementById('end').value,
    syncStart: document.getElementById('syncStart').value, syncEnd: document.getElementById('syncEnd').value,
    areas: selected(document, 'area'), metrics: selected(document, 'metric') }
}

function apply(document, state) {
  for (const key of ['start', 'end', 'syncStart', 'syncEnd']) document.getElementById(key).value = state[key]
  for (const input of document.querySelectorAll('[name="area"]')) input.checked = state.areas.includes(input.value)
  for (const input of document.querySelectorAll('[name="metric"]')) input.checked = state.metrics.includes(input.value)
}

globalThis.qaCalendarState = { today, read, query, validate, fromDocument, apply }
}
