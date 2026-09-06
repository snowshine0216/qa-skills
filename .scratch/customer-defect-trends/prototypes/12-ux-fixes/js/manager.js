import {
  CALENDAR, CAPS, CUSTOMERS, ISSUES, RCA, STANDING, STRIP, SURFACES, VARIANT_NAMES,
} from './data.js'
import { currentVariant, mountSwitcher, overlayHref } from './switcher.js'
import { linearWidth, logWidth, maxOf } from './scale.js'
import { renderTrend } from './trend.js'

const state = {
  split: 'escalated',
  chartTab: 'volume',
  drawer: null,
  key: null,
  tooltip: null,
}

const yesOf = (row) => (state.split === 'escalated' ? row.esc : row.reg)

const bar = (cls, value, max, scale, title) => {
  const width = scale(value, max)
  return `<button class="bar ${cls}" type="button" style="width:${width}%" title="${title}" data-open-drawer></button>`
}

const pairBars = (yes, not, max, scale) => `
  <div class="pair">
    <div class="barline"><span class="k">Esc</span>${bar('yes', yes, max, scale, `yes ${yes}`)}</div>
    <div class="barline"><span class="k">not</span>${bar('not', not, max, scale, `not ${not}`)}</div>
  </div>`

const rankingBlock = (title, caption, rows, scale) => {
  const max = maxOf(rows.flatMap((row) => [row.yes, row.not]))
  return `
    <section class="block">
      <h2>${title}</h2>
      <p class="caption">${caption}</p>
      ${rows.map((row) => `
        <div class="row">
          <div class="name" title="${row.name}">${row.name}</div>
          ${pairBars(row.yes, row.not, max, scale)}
          <div class="n">${row.total}</div>
        </div>`).join('')}
    </section>`
}

const tokenRows = (table) => table.map((row) => {
  const total = row[1]
  const yes = state.split === 'escalated' ? row[2] : row[3]
  return { name: row[0], total, yes, not: total - yes }
})

const customerRows = () => CUSTOMERS.map((row) => ({
  name: row.name,
  total: row.count,
  yes: yesOf(row),
  not: row.count - yesOf(row),
}))

const volumeChart = (rows) => {
  const sides = rows.map((row) => ({ yes: yesOf(row), not: row.n - yesOf(row), n: row.n, name: row.name }))
  const max = maxOf(sides.flatMap((s) => [s.yes, s.not]))
  return `
    <div>
      <h3>Volume</h3>
      ${sides.map((s) => `
        <div class="row">
          <div class="name">${s.name}</div>
          ${pairBars(s.yes, s.not, max, linearWidth)}
          <div class="n">${s.n}</div>
        </div>`).join('')}
    </div>`
}

const leadRow = (row, max) => {
  const yesMed = Math.max(1, Math.round(row.med * 0.82))
  const yesP75 = Math.max(yesMed, Math.round(row.p75 * 0.88))
  return `
    <div class="row">
      <div class="name">${row.name}</div>
      <div class="tracks">
        <div class="barline"><span class="k">Esc</span>
          <button class="range yes" type="button" data-open-drawer>
            <span class="p75" style="width:${linearWidth(yesP75, max)}%"></span>
            <span class="med" style="left:${linearWidth(yesMed, max)}%"></span>
          </button>
        </div>
        <div class="barline"><span class="k">not</span>
          <button class="range not" type="button" data-open-drawer>
            <span class="p75" style="width:${linearWidth(row.p75, max)}%"></span>
            <span class="med" style="left:${linearWidth(row.med, max)}%"></span>
          </button>
        </div>
      </div>
      <div class="n">${row.med} / ${row.p75}</div>
    </div>`
}

const leadChart = (rows) => {
  const max = maxOf(rows.map((row) => row.p75))
  return `<div><h3>Fix lead time (median + p75, days)</h3>${rows.map((row) => leadRow(row, max)).join('')}</div>`
}

const regChart = (rows) => {
  const max = maxOf(rows.map((row) => row.reg))
  return `
    <div>
      <h3>Regression (Yes count + rate)</h3>
      ${rows.map((row) => `
        <div class="row">
          <div class="name">${row.name}</div>
          ${pairBars(Math.min(row.esc, row.reg), Math.max(0, row.reg - Math.min(row.esc, row.reg)), max, linearWidth)}
          <div class="n">${row.reg} · ${((row.reg / row.n) * 100).toFixed(1)}%</div>
        </div>`).join('')}
    </div>`
}

const calendarTabs = (rows) => {
  const tab = state.chartTab
  const body = tab === 'volume' ? volumeChart(rows) : tab === 'regression' ? regChart(rows) : leadChart(rows)
  return `
    <div class="release-tabs" role="tablist" aria-label="Calendar-shaped charts">
      <button type="button" data-chart-tab="volume" aria-pressed="${tab === 'volume'}">Volume</button>
      <button type="button" data-chart-tab="lead" aria-pressed="${tab === 'lead'}">Fix lead time</button>
      <button type="button" data-chart-tab="regression" aria-pressed="${tab === 'regression'}">Regression</button>
    </div>
    ${renderTrend(rows, tab, state.split, state.tooltip)}
    ${body}`
}

const releaseBody = (variant, rows) => {
  if (variant === 'A') return `<div class="release-stack">${calendarTabs(rows)}</div>`
  if (variant === 'B') {
    return `<div class="release-stack">${volumeChart(rows)}${renderTrend(rows, 'lead', state.split, state.tooltip)}${regChart(rows)}</div>`
  }
  if (variant === 'C') return calendarTabs(rows)
  return `<div class="release-stack">${volumeChart(rows)}${leadChart(rows)}${regChart(rows)}</div>`
}

const releaseSection = (variant, title, caption, rows) => `
  <section class="block">
    <h2>${title}</h2>
    <p class="caption">${caption}</p>
    ${releaseBody(variant, rows)}
  </section>`

const rcaButton = (token, side, label) =>
  `<button type="button" class="linkish" data-rca-class="${token}" data-rca-side="${side}">${label}</button>`

const rcaTable = () => {
  const yesHead = state.split === 'escalated' ? 'Escalated' : 'Regression'
  return `
  <section class="block">
    <h2>RCA class mix</h2>
    <p class="caption">Click a class or count for that bucket list.</p>
    <table class="mix">
      <thead><tr><th>RCA class</th><th class="num">${yesHead}</th><th class="num">not</th><th class="num">Labeled</th></tr></thead>
      <tbody>
        ${RCA.map((row) => {
          const yes = state.split === 'escalated' ? row[2] : row[3]
          return `<tr>
            <td>${rcaButton(row[0], 'all', row[0])}</td>
            <td class="num">${rcaButton(row[0], 'yes', yes)}</td>
            <td class="num">${rcaButton(row[0], 'no', row[1] - yes)}</td>
            <td class="num">${rcaButton(row[0], 'all', row[1])}</td>
          </tr>`
        }).join('')}
      </tbody>
    </table>
  </section>`
}

const splitYes = (issue) => (state.split === 'escalated' ? issue.escalated : issue.regression)

const bucketRows = () => {
  const click = state.drawer
  if (!click || click === true) {
    return ISSUES.filter((issue) => issue.release === '26.07' || issue.customer === 'Acme')
  }
  if (click.kind === 'rca') {
    return ISSUES.filter((issue) => {
      if (issue.rca !== click.token) return false
      if (click.side === 'yes') return splitYes(issue)
      if (click.side === 'no') return !splitYes(issue)
      return true
    })
  }
  return ISSUES.filter((issue) => issue.release === '26.07' || issue.customer === 'Acme')
}

const drawerCaption = () => {
  const click = state.drawer
  if (click && click.kind === 'rca') {
    const side = click.side === 'yes'
      ? (state.split === 'escalated' ? 'Escalated' : 'Regression')
      : click.side === 'no' ? 'not that split' : 'both split sides'
    return `RCA class ${click.token} · ${side}. Summary is a column.`
  }
  return 'Summary is a column. Names stay off the Trends record; this list reads live/issue-preview.json.'
}

const drawerHtml = () => {
  if (!state.drawer) return '<div id="drawer" class="drawer-root" hidden></div>'
  if (state.key) {
    const issue = ISSUES.find((row) => row.key === state.key)
    return `
      <div id="drawer" class="drawer-root">
        <div class="drawer">
          <button type="button" data-drawer-back>Back to bucket list</button>
          <button type="button" data-drawer-close>Close</button>
          <h2>${issue.key}</h2>
          <p class="meta">${issue.summary}</p>
          <p><strong>Status</strong> ${issue.status} · <strong>Customer</strong> ${issue.customer}</p>
          <p>${issue.draft.rcaGist}</p>
        </div>
      </div>`
  }
  const rows = bucketRows()
  return `
    <div id="drawer" class="drawer-root">
      <div class="drawer">
        <button type="button" data-drawer-close>Close</button>
        <h2>Bucket list</h2>
        <p class="meta">${drawerCaption()}</p>
        <table>
          <thead>
            <tr>
              <th>Key</th><th>Summary</th><th>Customer</th><th>Status</th>
              <th>Defect Release</th><th>Escalated</th><th>Regression</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0
              ? '<tr><td colspan="7">Prototype slice has no keys for this mark.</td></tr>'
              : rows.map((issue) => `
              <tr>
                <td><button class="key" type="button" data-issue-key="${issue.key}">${issue.key}</button></td>
                <td>${issue.summary}</td>
                <td>${issue.customer}</td>
                <td>${issue.status}</td>
                <td>${issue.release}</td>
                <td>${issue.escalated ? 'Yes' : '—'}</td>
                <td>${issue.regression ? 'Yes' : '—'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`
}

const render = () => {
  const variant = currentVariant()
  const app = document.getElementById('app')
  const banner = document.querySelector('.proto-banner a')
  if (banner) banner.setAttribute('href', overlayHref())
  app.innerHTML = `
    <div class="wrap">
      <header>
        <h1>Customer Defect Trends</h1>
        <p class="lede">${VARIANT_NAMES[variant]}. Brace names. Log customer ranking. Locked A: chronological lead-time trend + tabbed calendar. No Standing section.</p>
        <div class="mast">
          <article><h2>Population</h2><p>${STRIP.population}</p></article>
          <article><h2>Still open</h2><p>${STRIP.stillOpen}</p></article>
          <article><h2>Delivery surface unlabeled</h2><p>${STRIP.unlabeled.surface}</p></article>
          <article><h2>Capability unlabeled</h2><p>${STRIP.unlabeled.capability}</p></article>
          <article><h2>RCA class unlabeled</h2><p>${STRIP.unlabeled.rca}</p></article>
        </div>
        <div class="seg" role="group" aria-label="Chart split">
          <button type="button" data-split="escalated" aria-pressed="${state.split === 'escalated'}">Escalated vs not</button>
          <button type="button" data-split="regression" aria-pressed="${state.split === 'regression'}">Regression vs not</button>
        </div>
      </header>
      <main>
        ${rankingBlock('Delivery surface ranking', 'Unchanged grain. Click a bar for the bucket list.', tokenRows(SURFACES), linearWidth)}
        ${rankingBlock('Capability ranking', 'Unchanged grain.', tokenRows(CAPS), linearWidth)}
        ${rankingBlock(
          'Customer ranking',
          'Label = text inside {…}. Scale is log10 so Acme 54 and Prestige Worldwide 1 are both visible. Broken production labels were “}” and “Inc. -”.',
          customerRows(),
          logWidth,
        )}
        ${releaseSection(variant, 'Calendar-shaped Defect Release', variant === 'A'
          ? 'Tabs switch the chronological trend and the detail chart. Click a trend point for a tooltip. Standing Defect Release is not on this page.'
          : 'Chronological. Ticket 11 stacked these three. Production put them in 3 columns × 160px bars.', CALENDAR)}
        ${variant === 'A' ? '' : releaseSection(variant, 'Standing Defect Release', 'Volume-descending. Same chart geometry as calendar.', STANDING)}
        ${rcaTable()}
      </main>
    </div>
    ${drawerHtml()}`
}

const onClick = (event) => {
  const split = event.target.closest('[data-split]')
  if (split) {
    state.split = split.getAttribute('data-split')
    state.tooltip = null
    render()
    return
  }
  const tab = event.target.closest('[data-chart-tab]')
  if (tab) {
    state.chartTab = tab.getAttribute('data-chart-tab')
    state.tooltip = null
    render()
    return
  }
  const point = event.target.closest('[data-trend-point]')
  if (point) {
    const next = {
      i: Number(point.getAttribute('data-trend-point')),
      series: point.getAttribute('data-series'),
    }
    const same = state.tooltip && state.tooltip.i === next.i && state.tooltip.series === next.series
    state.tooltip = same ? null : next
    render()
    return
  }
  const rca = event.target.closest('[data-rca-class]')
  if (rca) {
    state.drawer = {
      kind: 'rca',
      token: rca.getAttribute('data-rca-class'),
      side: rca.getAttribute('data-rca-side') || 'all',
    }
    state.key = null
    render()
    return
  }
  if (event.target.closest('[data-drawer-close]')) {
    state.drawer = null
    state.key = null
    render()
    return
  }
  if (event.target.closest('[data-drawer-back]')) {
    state.key = null
    render()
    return
  }
  const key = event.target.closest('[data-issue-key]')
  if (key) {
    state.key = key.getAttribute('data-issue-key')
    render()
    return
  }
  if (event.target.closest('[data-open-drawer], .bar, .range, .name')) {
    state.drawer = true
    state.key = null
    render()
  }
}

mountSwitcher()
document.getElementById('app').addEventListener('click', onClick)
window.addEventListener('prototype-variant', render)
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.drawer) {
    state.drawer = null
    state.key = null
    render()
  }
})
render()
