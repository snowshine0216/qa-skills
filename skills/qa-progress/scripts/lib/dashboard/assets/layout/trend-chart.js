'use strict'
{
// M2: one daily line chart for every trend. Ticks are thinned to stay readable; a day without proof
// (value null) is a gap in the line with a faint band and a tooltip, never a word on the chart.
const { html } = globalThis.qaCalendarJsonDisplay
const W = 360, H = 124, LEFT = 30, RIGHT = 12, TOP = 12, BASE = 94, MAX_TICKS = 7
const finite = value => typeof value === 'number' && Number.isFinite(value)

function ticks(count, max = MAX_TICKS) {
  if (count <= max) return Array.from({ length: count }, (_, index) => index)
  const step = Math.ceil((count - 1) / (max - 1))
  const spaced = Array.from({ length: Math.floor((count - 1) / step) + 1 }, (_, index) => index * step)
  const last = count - 1
  return [...spaced.filter(index => last - index > step / 2), last]
}

const xAt = (index, count) => LEFT + index * (W - LEFT - RIGHT) / Math.max(count - 1, 1)
const yAt = (value, max) => BASE - value / max * (BASE - TOP)
const gapWidth = count => Math.max(6, (W - LEFT - RIGHT) / Math.max(count - 1, 1) * 0.6)

// M5: in a range, each day is a drill target (a full-height hit column; Enter or a click opens that day).
function drillAttrs(point, count) {
  const column = (W - LEFT - RIGHT) / Math.max(count - 1, 1)
  const x = Math.max(0, point.x - column / 2)
  const hit = `<rect class="trend-hit" x="${x.toFixed(1)}" y="0" width="${Math.min(column, W - x).toFixed(1)}" height="${BASE + 20}"/>`
  return { attrs: ` data-drill-date="${html(point.date)}" role="button" tabindex="0" aria-label="${html(`Show only ${point.date}: ${point.title}`)}"`, hit }
}

// points: [{ date, value, title }]; classes let a caller keep its own selectors (RCA's slots).
function lineChart({ label, points, slotClass = 'trend-slot', gapClass = 'trend-gap', segmentClass = 'trend-segment', drill = points.length > 1 }) {
  const values = points.map(point => finite(point.value) ? point.value : null)
  const max = Math.max(1, ...values.filter(finite))
  const at = points.map((point, index) => ({ ...point, value: values[index], x: xAt(index, points.length),
    y: values[index] == null ? null : yAt(values[index], max) }))
  const segments = at.slice(1).map((point, index) => point.y == null || at[index].y == null ? '' :
    `<line class="${segmentClass}" x1="${at[index].x}" y1="${at[index].y}" x2="${point.x}" y2="${point.y}"/>`).join('')
  const band = gapWidth(points.length)
  const mark = point => point.y == null
    ? `<rect class="${gapClass}" x="${(point.x - band / 2).toFixed(1)}" y="${TOP}" width="${band.toFixed(1)}" height="${BASE - TOP}"><title>${html(point.title)}</title></rect>`
    : `<circle cx="${point.x}" cy="${point.y}" r="3.5"><title>${html(point.title)}</title></circle>`
  const slots = at.map(point => {
    const target = drill ? drillAttrs(point, points.length) : { attrs: '', hit: '' }
    return `<g class="${slotClass}" data-date="${html(point.date)}" data-value="${point.y == null ? 'gap' : html(point.value)}"${target.attrs}>${target.hit}${mark(point)}</g>`
  }).join('')
  const labels = ticks(points.length).map(index => `<text class="tick" x="${at[index].x}" y="${BASE + 16}" text-anchor="middle">${html(points[index].date.slice(5))}</text>`).join('')
  const scale = `<text class="scale" x="${LEFT - 6}" y="${TOP + 4}" text-anchor="end">${max}</text><text class="scale" x="${LEFT - 6}" y="${BASE + 3}" text-anchor="end">0</text>`
  return `<svg class="trend-svg" viewBox="0 0 ${W} ${H}" role="${drill ? 'group' : 'img'}" aria-label="${html(label)}"><desc>${html(points.map(point => point.title).join('; '))}</desc>
    <line class="axis" x1="${LEFT}" y1="${BASE}" x2="${W - RIGHT}" y2="${BASE}"/>${scale}${segments}${slots}${labels}</svg>`
}

// A day is plotted when its coverage is proved (complete / complete-empty) or reached part-way (partial).
const PLOTTED = ['complete', 'complete-empty', 'partial']
const proved = status => PLOTTED.includes(status)

globalThis.qaTrendChart = { ticks, lineChart, proved }
}
