'use strict'
{
// M5 (D2): pure date model for the range control, ◀ ▶ and the quick ranges. A date is an Asia/Shanghai
// calendar day written YYYY-MM-DD and is computed as a UTC date, so no host time zone leaks in.
// Ranges are inclusive { start, end }. `today` is always passed in by the caller.
const DAY = 86400000
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December']
const QUICK = ['today', 'last-7', 'last-14', 'this-month']

const iso = ms => new Date(ms).toISOString().slice(0, 10)
const ms = date => Date.parse(`${date}T00:00:00Z`)
const valid = date => /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && Number.isFinite(ms(date)) && iso(ms(date)) === date
const addDays = (date, days) => iso(ms(date) + days * DAY)
const length = ({ start, end }) => Math.round((ms(end) - ms(start)) / DAY) + 1
const monthOf = date => date.slice(0, 7)
const firstOf = month => `${month}-01`
const lastOf = month => addDays(firstOf(addMonths(month, 1)), -1)

function addMonths(month, count) {
  const [year, index] = month.split('-').map(Number)
  const total = year * 12 + index - 1 + count
  return `${Math.floor(total / 12)}-${String(total % 12 + 1).padStart(2, '0')}`
}

function quick(name, today) {
  if (name === 'today') return { start: today, end: today }
  if (name === 'last-7') return { start: addDays(today, -6), end: today }
  if (name === 'last-14') return { start: addDays(today, -13), end: today }
  if (name === 'this-month') return { start: firstOf(monthOf(today)), end: today }
  throw new Error('UNKNOWN_QUICK_RANGE')
}

const activeQuick = (range, today) =>
  QUICK.find(name => { const value = quick(name, today); return value.start === range.start && value.end === range.end }) ?? null

// A view is a "month" when it starts on the 1st and ends on that month's last day, or is this month so far.
// A single day is always a day (Today on the 1st steps one day).
const isMonth = (range, today) => range.start !== range.end && range.start.endsWith('-01') &&
  monthOf(range.start) === monthOf(range.end) &&
  (range.end === lastOf(monthOf(range.start)) || range.end === today)

function shiftMonth(range, direction, today) {
  const month = addMonths(monthOf(range.start), direction)
  const end = lastOf(month) < today ? lastOf(month) : today
  return { start: firstOf(month), end }
}

const canShiftForward = (range, today) => range.end < today

function shift(range, direction, today) {
  if (direction > 0 && !canShiftForward(range, today)) return range
  if (isMonth(range, today)) return shiftMonth(range, direction, today)
  const days = length(range) * direction
  const next = { start: addDays(range.start, days), end: addDays(range.end, days) }
  if (next.end <= today) return next
  return { start: addDays(today, 1 - length(range)), end: today }
}

// Two clicks: the first anchors the start, the second closes the range in either order.
function pick(selection, date) {
  if (!selection.anchor) return { anchor: date, range: null }
  const [start, end] = [selection.anchor, date].sort()
  return { anchor: null, range: { start, end } }
}

function monthGrid(month) {
  const first = firstOf(month)
  const lead = (new Date(ms(first)).getUTCDay() + 6) % 7
  const days = length({ start: first, end: lastOf(month) })
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, index) => addDays(first, index))]
  const padded = [...cells, ...Array((7 - cells.length % 7) % 7).fill(null)]
  return Array.from({ length: padded.length / 7 }, (_, week) => padded.slice(week * 7, week * 7 + 7))
}

const monthsFor = range => [addMonths(monthOf(range.end), -1), monthOf(range.end)]
const monthName = month => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`

function label(range) {
  if (!valid(range.start) || !valid(range.end) || range.start > range.end) return `${range.start} → ${range.end}`
  const days = length(range)
  const count = `${days} day${days === 1 ? '' : 's'}`
  if (range.start === range.end) return `${range.start} · ${count}`
  const end = range.start.slice(0, 4) === range.end.slice(0, 4) ? range.end.slice(5) : range.end
  return `${range.start} → ${end} · ${count}`
}

globalThis.qaRangeModel = { QUICK, valid, addDays, length, quick, activeQuick, isMonth, shift, canShiftForward, pick,
  monthGrid, monthsFor, addMonths, monthName, label }
}
