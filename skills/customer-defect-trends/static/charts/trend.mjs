import { escapeHtml } from '../escape.mjs'
import {
  TREND_H, TREND_PAD, TREND_W, niceMax, plotX, plotY, shortName, ticks, trendModel,
} from './trend-model.mjs'

const hasTrendValue = (value) => value != null && !Number.isNaN(value)

const squaredDistance = (point, target) => (
  (point.x - target.x) ** 2 + (point.y - target.y) ** 2
)

export const nearestTrendPoint = (points, target) => points.reduce((nearest, point) => (
  !nearest || squaredDistance(point, target) < squaredDistance(nearest, target)
    ? point
    : nearest
), null)

const pathFor = (values, max) => values.reduce((path, value, i) => {
  if (!hasTrendValue(value)) return { d: path.d, connected: false }
  const command = path.connected ? 'L' : 'M'
  const point = `${command}${plotX(i, values.length)},${plotY(value, max)}`
  return { d: [path.d, point].filter(Boolean).join(' '), connected: true }
}, { d: '', connected: false }).d

const maxFor = (item, axes) => axes.find((axis) => axis.key === item.axis)?.max ?? axes[0].max

const axesFor = (model) => model.axes ?? [{
  key: 'primary',
  side: 'left',
  label: model.yLabel,
  max: niceMax(Math.max(
    1,
    ...model.series.flatMap((item) => item.values).filter(hasTrendValue),
  )),
  formatTick: model.formatAxisTick,
}]

const axisTicks = (axis) => ticks(axis.max).map((tick) => {
  const left = axis.side === 'left'
  const y = plotY(tick, axis.max)
  const x = left ? TREND_PAD.l - 8 : TREND_W - TREND_PAD.r + 8
  return `${left ? `<line class="trend-grid" x1="${TREND_PAD.l}" x2="${TREND_W - TREND_PAD.r}" y1="${y}" y2="${y}" />` : ''}
    <text class="trend-axis" x="${x}" y="${y + 3}" text-anchor="${left ? 'end' : 'start'}">${axis.formatTick?.(tick) ?? tick}</text>`
}).join('')

const axisGroup = (axis) => {
  const left = axis.side === 'left'
  const x = axis.side === 'left' ? TREND_PAD.l : TREND_W - TREND_PAD.r
  const titleX = left ? 14 : TREND_W - 14
  const midY = TREND_H / 2
  return `<g data-trend-axis="${escapeHtml(axis.key)}" data-axis-max="${axis.max}">
    ${axisTicks(axis)}
    <line class="trend-axis-line" x1="${x}" y1="${TREND_PAD.t}" x2="${x}" y2="${TREND_H - TREND_PAD.b}" />
    <text class="trend-axis" x="${titleX}" y="${midY}" text-anchor="middle"
      transform="rotate(${left ? -90 : 90} ${titleX} ${midY})">${escapeHtml(axis.label)}</text>
  </g>`
}

const xLabels = (rows) => rows.map((row, i) => {
  const x = plotX(i, rows.length)
  const y = i % 2 === 0 ? TREND_H - 28 : TREND_H - 14
  return `<text class="trend-axis" x="${x}" y="${y}" text-anchor="middle">${escapeHtml(shortName(row.name))}</text>`
}).join('')

const seriesLines = (series, axes) => series.filter((item) => !item.dotsOnly).map((item) => `
  <path class="trend-line trend-${escapeHtml(item.tone)}" d="${pathFor(item.values, maxFor(item, axes))}" fill="none"
    stroke-width="2" ${item.dashed ? 'stroke-dasharray="5 4"' : ''} />
`).join('')

const seriesAttrs = (item, row) => {
  const bucket = item.bucket ?? {}
  return [
    `data-series="${escapeHtml(item.key)}"`,
    bucket.kind ? `data-kind="${escapeHtml(bucket.kind)}"` : '',
    `data-release="${escapeHtml(row.name)}"`,
    bucket.type ? `data-type="${escapeHtml(bucket.type)}"` : '',
  ].filter(Boolean).join(' ')
}

const seriesDots = (series, rows, axes) => series.flatMap((item) => item.values.flatMap((value, i) => (
  hasTrendValue(value) ? [`
  <circle class="trend-dot trend-${escapeHtml(item.tone)}" cx="${plotX(i, rows.length)}" cy="${plotY(value, maxFor(item, axes))}" r="4.5"
    data-trend-point="${i}" ${seriesAttrs(item, rows[i])} />
`] : []
))).join('')

const seriesHits = (series, rows, axes) => series.flatMap((item) => (
  item.values.flatMap((value, i) => (hasTrendValue(value) ? [`
  <circle class="trend-hit" cx="${plotX(i, rows.length)}" cy="${plotY(value, maxFor(item, axes))}" r="2.5"
    data-trend-point="${i}" ${seriesAttrs(item, rows[i])} tabindex="0" role="button"
    aria-label="${escapeHtml(`${rows[i].name} ${item.label} ${item.formatValue?.(value) ?? value}`)}" />
`] : [])))).join('')

const legendHtml = (series) => series.map((item) => `
  <span class="trend-swatch ${escapeHtml(item.tone)}${item.dashed ? ' dashed' : ''}"></span>${escapeHtml(item.label)}
`).join('')

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

const tooltipPanelOffset = ({ x, y, width, height }) => {
  const gap = 12
  const panelX = clamp(Math.round(x - width / 2), 0, TREND_W - width)
  const aboveY = y - height - gap
  const preferredY = aboveY >= 0 ? aboveY : y + gap
  const panelY = clamp(preferredY, 0, TREND_H - height)
  return { boxX: panelX - x, boxY: panelY - y }
}

const tooltipViewModel = (rows, model, tooltip, axes) => {
  if (!tooltip || tooltip.i < 0 || tooltip.i >= rows.length) return null
  const series = model.series.find((item) => item.key === tooltip.series) ?? model.series[0]
  if (!hasTrendValue(series.values[tooltip.i])) return null
  const lines = model.tip(rows[tooltip.i], tooltip.i, series)
  const lineH = 16
  const pad = 8
  const width = Math.max(148, ...lines.map((line) => line.length * 7 + pad * 2))
  const height = pad * 2 + lines.length * lineH
  const x = plotX(tooltip.i, rows.length)
  const y = plotY(series.values[tooltip.i], maxFor(series, axes))
  return {
    x,
    y,
    lines,
    lineH,
    pad,
    width,
    height,
    ...tooltipPanelOffset({ x, y, width, height }),
  }
}

export const trendTooltipViewModel = (rows, tab, tooltip, controls) => {
  const model = trendModel(rows, tab, controls)
  return tooltipViewModel(rows, model, tooltip, axesFor(model))
}

export const renderTrendTooltip = (rows, tab, tooltip, controls) => {
  const view = trendTooltipViewModel(rows, tab, tooltip, controls)
  if (!view) return ''
  const texts = view.lines.map((line, index) =>
    `<text class="trend-tooltip-text" x="${view.boxX + view.pad}" y="${view.boxY + view.pad + (index + 1) * view.lineH - 4}">${escapeHtml(line)}</text>`)
    .join('')
  return `<g data-trend-tooltip transform="translate(${view.x} ${view.y})">
    <rect class="trend-tooltip-panel" x="${view.boxX}" y="${view.boxY}" width="${view.width}" height="${view.height}" />
    ${texts}
  </g>`
}

export function renderTrend(rows, tab, controls, tooltip) {
  const model = trendModel(rows, tab, controls)
  const axes = axesFor(model)
  const midX = (TREND_PAD.l + TREND_W - TREND_PAD.r) / 2
  return `
    <div class="trend-wrap">
      <h3>${escapeHtml(model.title)}</h3>
      <p class="caption">Oldest → newest. Hover or focus for values; click a point to open its bucket.</p>
      <p class="trend-legend">${legendHtml(model.series)}</p>
      <div data-trend-scroll tabindex="0" role="region" aria-label="${escapeHtml(`${model.title} scroll area`)}">
        <svg class="trend" data-trend viewBox="0 0 ${TREND_W} ${TREND_H}" role="group"
          aria-label="${escapeHtml(model.title)}">
        ${axes.map(axisGroup).join('')}
        <line class="trend-axis-line" x1="${TREND_PAD.l}" y1="${TREND_H - TREND_PAD.b}" x2="${TREND_W - TREND_PAD.r}" y2="${TREND_H - TREND_PAD.b}" />
        ${seriesLines(model.series, axes)}
        ${seriesDots(model.series, rows, axes)}
        ${seriesHits(model.series, rows, axes)}
        ${xLabels(rows)}
        <text class="trend-axis" x="${midX}" y="${TREND_H - 2}" text-anchor="middle">Calendar token (YY.MM)</text>
          ${renderTrendTooltip(rows, tab, tooltip, controls)}
        </svg>
      </div>
    </div>`
}
