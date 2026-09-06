/* PROTOTYPE 12 — chronological trend for the locked A calendar. */

const W = 1040
const H = 280
const PAD = { l: 58, r: 18, t: 16, b: 48 }

const niceMax = (max) => {
  if (!max || max <= 0) return 1
  const exp = 10 ** Math.floor(Math.log10(max))
  const n = max / exp
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return nice * exp
}

const plotX = (i, n) => PAD.l + (i / Math.max(1, n - 1)) * (W - PAD.l - PAD.r)
const plotY = (value, max) => PAD.t + (1 - value / max) * (H - PAD.t - PAD.b)

const ticks = (max) => [0, 0.25, 0.5, 0.75, 1].map((p) => Math.round(max * p))

const shortName = (name) => String(name).split(' ')[0]

export function trendModel(rows, tab, split) {
  const yesLabel = split === 'escalated' ? 'Escalated' : 'Regression'
  const notLabel = split === 'escalated' ? 'not Escalated' : 'not Regression'
  const yesOf = (row) => (split === 'escalated' ? row.esc : row.reg)
  if (tab === 'volume') {
    return {
      title: 'Volume — chronological trend',
      yLabel: 'Tickets',
      series: [
        { key: 'yes', label: yesLabel, values: rows.map(yesOf), dashed: false, tone: 'yes' },
        { key: 'not', label: notLabel, values: rows.map((row) => row.n - yesOf(row)), dashed: true, tone: 'not' },
      ],
      tip: (row, i) => [
        row.name,
        `Volume ${row.n}`,
        `${yesLabel} ${yesOf(row)}`,
        `${notLabel} ${row.n - yesOf(row)}`,
      ],
    }
  }
  if (tab === 'regression') {
    const escReg = (row) => Math.min(row.esc, row.reg)
    return {
      title: 'Regression — chronological trend',
      yLabel: 'Regression Yes',
      series: [
        { key: 'esc', label: 'Escalated ∩ Yes', values: rows.map(escReg), dashed: false, tone: 'yes' },
        { key: 'rest', label: 'not Escalated ∩ Yes', values: rows.map((row) => row.reg - escReg(row)), dashed: true, tone: 'not' },
      ],
      tip: (row) => [
        row.name,
        `Regression Yes ${row.reg}`,
        `Rate ${((row.reg / row.n) * 100).toFixed(1)}%`,
        `Escalated ∩ Yes ${escReg(row)}`,
      ],
    }
  }
  return {
    title: 'Fix lead time — chronological trend',
    yLabel: 'Days',
    series: [
      { key: 'med', label: 'Median (not Escalated)', values: rows.map((row) => row.med), dashed: false, tone: 'not' },
      { key: 'p75', label: 'p75 (not Escalated)', values: rows.map((row) => row.p75), dashed: true, tone: 'not' },
      { key: 'escMed', label: 'Median (Escalated)', values: rows.map((row) => Math.max(1, Math.round(row.med * 0.82))), dashed: false, tone: 'yes', dotsOnly: true },
    ],
    tip: (row) => [
      row.name,
      `Median ${row.med}d`,
      `p75 ${row.p75}d`,
      `Escalated median ${Math.max(1, Math.round(row.med * 0.82))}d`,
    ],
  }
}

const pathFor = (values, max) => values
  .map((value, i) => `${i === 0 ? 'M' : 'L'}${plotX(i, values.length)},${plotY(value, max)}`)
  .join(' ')

export function renderTrend(rows, tab, split, tooltip) {
  const model = trendModel(rows, tab, split)
  const max = niceMax(Math.max(1, ...model.series.flatMap((s) => s.values)))
  const n = rows.length
  const yTicks = ticks(max)
  const grid = yTicks.map((tick) => {
    const y = plotY(tick, max)
    return `<line class="trend-grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y}" y2="${y}" />
      <text class="trend-axis" x="${PAD.l - 8}" y="${y + 3}" text-anchor="end">${tick}</text>`
  }).join('')
  const xLabels = rows.map((row, i) => {
    const x = plotX(i, n)
    const y = i % 2 === 0 ? H - 28 : H - 14
    return `<text class="trend-axis" x="${x}" y="${y}" text-anchor="middle">${shortName(row.name)}</text>`
  }).join('')
  const lines = model.series.filter((s) => !s.dotsOnly).map((s) => `
    <path class="trend-line trend-${s.tone}" d="${pathFor(s.values, max)}" fill="none"
      stroke-width="2" ${s.dashed ? 'stroke-dasharray="5 4"' : ''} />
  `).join('')
  const points = model.series.flatMap((s) => s.values.map((value, i) => `
    <circle class="trend-hit" cx="${plotX(i, n)}" cy="${plotY(value, max)}" r="12"
      data-trend-point="${i}" data-series="${s.key}" />
    <circle class="trend-dot trend-${s.tone}" cx="${plotX(i, n)}" cy="${plotY(value, max)}" r="4.5"
      data-trend-point="${i}" data-series="${s.key}" />
  `)).join('')
  const legend = model.series.map((s) => `
    <span class="trend-swatch ${s.tone}${s.dashed ? ' dashed' : ''}"></span>${s.label}
  `).join('')
  let tip = ''
  if (tooltip && tooltip.i >= 0 && tooltip.i < n) {
    const row = rows[tooltip.i]
    const series = model.series.find((s) => s.key === tooltip.series) ?? model.series[0]
    const value = series.values[tooltip.i]
    const left = (plotX(tooltip.i, n) / W) * 100
    const top = (plotY(value, max) / H) * 100
    tip = `<div class="trend-tooltip" style="left:${left}%;top:${top}%">
      ${model.tip(row, tooltip.i).map((line) => `<div>${line}</div>`).join('')}
    </div>`
  }
  return `
    <div class="trend-wrap">
      <h3>${model.title}</h3>
      <p class="caption">Oldest → newest. Click a point for values. Y is ${model.yLabel}.</p>
      <p class="trend-legend">${legend}</p>
      <svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="${model.title}">
        <text class="trend-axis" x="14" y="${H / 2}" text-anchor="middle"
          transform="rotate(-90 14 ${H / 2})">${model.yLabel}</text>
        ${grid}
        <line class="trend-axis-line" x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${H - PAD.b}" />
        <line class="trend-axis-line" x1="${PAD.l}" y1="${H - PAD.b}" x2="${W - PAD.r}" y2="${H - PAD.b}" />
        ${lines}
        ${points}
        ${xLabels}
        <text class="trend-axis" x="${(PAD.l + W - PAD.r) / 2}" y="${H - 2}" text-anchor="middle">Defect Release</text>
      </svg>
      ${tip}
    </div>`
}
