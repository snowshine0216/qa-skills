import { loud } from '../core/api.mjs'
import { $, clear, dot, el, tag } from '../core/dom.mjs'
import { writeFiltersToUrl } from '../core/navigation.mjs'
import { annotationPanel } from './annotations-digest.mjs'
import { featureRow } from './feature-row.mjs'

export const RUN_STATUSES = ['finalized', 'in_progress', 'abandoned', 'unknown']

export const filtersActive = (ctx) => Boolean(ctx.state.filters.feature || ctx.state.filters.skills.length || ctx.state.filters.statuses.length)

export function filteredFeatures(ctx) {
  const { feature, skills, statuses } = ctx.state.filters
  const needle = feature.toLowerCase()
  return ctx.state.l0.features
    .filter((row) => !needle || row.feature.toLowerCase().includes(needle))
    .map((row) => {
      const runs = row.runs
        .filter((run) => skills.length === 0 || skills.includes(run.skill))
        .filter((run) => statuses.length === 0 || statuses.includes(run.status))
      return { ...row, runs, matched_runs: runs.length }
    })
    .filter((row) => row.matched_runs > 0)
}

export function renderGauges(ctx, totals) {
  const box = $(ctx, 'gauges')
  clear(ctx, box)
  const gauge = (k, value, small, cls) => box.appendChild(el(ctx, 'div', { cls: 'gauge' + (cls ? ' ' + cls : '') }, [
    el(ctx, 'span', { cls: 'k', text: k }),
    el(ctx, 'span', { cls: 'v' }, [String(value), small ? el(ctx, 'small', { text: ' ' + small }) : null]),
  ]))

  // Feature KEYS, with the index's own skill×feature tally beside it. The two
  // are different numbers and both are printed, because `runTrace.mjs index`
  // prints the second and a dashboard that quietly redefined it would disagree
  // with the CLI about a number they both report.
  gauge('Feature keys', totals.feature_keys, '/ ' + totals.features + ' tracks · ' + totals.runs + ' runs')
  // Population, never a bare run count: an aggregate over 2 runs and one over
  // 56 are different claims, and the excluded 54 are on screen beside it.
  gauge('Population', totals.population, '/ ' + totals.runs + ' admitted', totals.population < totals.runs ? 'warn' : 'good')
  const excluded = Object.entries(totals.excluded_by_verdict || {})
  gauge('Excluded', excluded.reduce((sum, entry) => sum + entry[1], 0),
    excluded.map((entry) => entry[1] + ' ' + entry[0]).join(' · ') || 'none')
  gauge('Needs attention', totals.needs_attention, 'features', totals.needs_attention > 0 ? 'bad' : 'good')
}

export const skillsPresent = (ctx) =>
  [...new Set(ctx.state.l0.features.flatMap((feature) => feature.skills.map((track) => track.skill)))].sort()

export function statusesPresent(ctx) {
  const seen = new Set(ctx.state.l0.features.flatMap((feature) => feature.runs.map((run) => run.status)).filter(Boolean))
  return [...RUN_STATUSES.filter((status) => seen.has(status)), ...[...seen].filter((status) => !RUN_STATUSES.includes(status))]
}

export function toggleChip(ctx, key, value, onOpenFeature, onOpenRun) {
  const chosen = ctx.state.filters[key]
  const next = chosen.includes(value) ? chosen.filter((entry) => entry !== value) : [...chosen, value]
  ctx.transition((state) => ({ ...state, filters: { ...state.filters, [key]: next } }))
  writeFiltersToUrl(ctx)
  renderL0(ctx, onOpenFeature, onOpenRun)
}

export function chipRow(ctx, label, key, values, onOpenFeature, onOpenRun) {
  if (values.length === 0) return null
  return el(ctx, 'div', { cls: 'filt-grp' }, [
    el(ctx, 'span', { cls: 'lbl', text: label }),
    ...values.map((value) => el(ctx, 'button', {
      cls: 'chip',
      type: 'button',
      'aria-pressed': String(ctx.state.filters[key].includes(value)),
      text: value,
      on: { click: loud(ctx, () => toggleChip(ctx, key, value, onOpenFeature, onOpenRun)) },
    })),
  ])
}

export function filterBar(ctx, onOpenFeature, onOpenRun) {
  const search = el(ctx, 'input', {
    cls: 'filt-in',
    type: 'search',
    placeholder: 'feature key contains…',
    value: ctx.state.filters.feature,
    'aria-label': 'Filter by feature key',
  })
  // `input`, not `change`: the board filters as you type. renderL0 replaces the
  // section, so focus and caret are restored below — without that, the box
  // loses focus on the first keystroke and only one character ever lands.
  search.addEventListener('input', loud(ctx, () => {
    ctx.transition((state) => ({ ...state, filters: { ...state.filters, feature: search.value.trim() } }))
    writeFiltersToUrl(ctx)
    renderL0(ctx, onOpenFeature, onOpenRun)
  }))

  return el(ctx, 'div', { cls: 'filt-bar' }, [
    search,
    chipRow(ctx, 'skill', 'skills', skillsPresent(ctx), onOpenFeature, onOpenRun),
    chipRow(ctx, 'status', 'statuses', statusesPresent(ctx), onOpenFeature, onOpenRun),
    filtersActive(ctx) ? el(ctx, 'button', {
      cls: 'chip reset',
      type: 'button',
      text: 'clear filters',
      on: { click: loud(ctx, () => {
        ctx.transition({ filters: { feature: '', skills: [], statuses: [] } })
        writeFiltersToUrl(ctx)
        renderL0(ctx, onOpenFeature, onOpenRun)
      }) },
    }) : null,
  ])
}

const boardCount = (ctx, view, shown) => filtersActive(ctx)
  ? 'showing ' + shown.length + ' of ' + view.totals.feature_keys + ' feature keys · '
    + shown.reduce((sum, feature) => sum + feature.matched_runs, 0) + ' of ' + view.totals.runs + ' runs match the filters'
  : view.totals.feature_keys + ' feature keys · ' + view.totals.features + ' skill×feature tracks · '
    + view.totals.runs + ' runs listed · ' + view.totals.population + ' in the metrics population'

// Eight declared tracks, one per header — the bounded-table contract
// tables.css already established for run-detail tables (design §3.1). Before
// this, the table had no `colgroup` at all: the Skills cell's badges sized
// the column to fit themselves, and Runs/Population/Status/Notes/Gate were
// pushed outside the viewport. `table-layout:fixed` with an explicit track
// per column makes every column's width a fact about the table, not a
// consequence of whatever the longest Skills cell happens to contain.
const l0Colgroup = (ctx) => el(ctx, 'colgroup', {}, [
  el(ctx, 'col', { cls: 'col-dot' }), el(ctx, 'col', { cls: 'col-feature' }), el(ctx, 'col', { cls: 'col-skills' }),
  el(ctx, 'col', { cls: 'col-runs' }), el(ctx, 'col', { cls: 'col-population' }), el(ctx, 'col', { cls: 'col-status' }),
  el(ctx, 'col', { cls: 'col-notes' }), el(ctx, 'col', { cls: 'col-gate' }),
])

const featureTable = (ctx, view, shown, body) => shown.length === 0 ? el(ctx, 'div', { cls: 'callout amber' }, [
  el(ctx, 'b', { text: 'No feature matches these filters. ' }),
  'The board holds ' + view.totals.feature_keys + ' feature keys and ' + view.totals.runs
  + ' runs — this is a filtered view, not an empty tree.',
]) : el(ctx, 'div', { cls: 'tbl-wrap' }, [el(ctx, 'table', { cls: 'bounded-table l0-table' }, [
  l0Colgroup(ctx),
  el(ctx, 'thead', {}, [el(ctx, 'tr', {}, [
    el(ctx, 'th', {}), el(ctx, 'th', { text: 'Feature' }), el(ctx, 'th', { text: 'Skills' }),
    el(ctx, 'th', { cls: 'num', text: 'Runs' }), el(ctx, 'th', { cls: 'num', text: 'Population' }),
    el(ctx, 'th', { text: 'Status' }), el(ctx, 'th', { text: 'Notes' }), el(ctx, 'th', { text: 'Gate' }),
  ])]), body,
])])

const boardLegend = (ctx) => el(ctx, 'div', { cls: 'legend' }, [
  el(ctx, 'i', {}, [el(ctx, 'span', { cls: 'swatch uns' }), 'unstamped — listed, excluded from every aggregate']),
  el(ctx, 'i', {}, [dot(ctx, 'bad'), 'needs attention: a failed gate, an abandoned run, or nothing has reduced it']),
  el(ctx, 'i', {}, [tag(ctx, '2 notes', 'amber'), 'an operator wrote something against this feature — the only thing here a human authored']),
  el(ctx, 'i', {}, [tag(ctx, 'rule-derived'), 'every tag on this page is computed by code — no LLM in any path']),
  el(ctx, 'i', {}, ['one row per FEATURE KEY: a key worked by two skills is one row, ordered by its most recent run']),
])

export function renderL0(ctx, onOpenFeature, onOpenRun) {
  const view = ctx.state.l0
  const root = $(ctx, 'L0')
  const focused = ctx.document.activeElement && ctx.document.activeElement.classList.contains('filt-in')
  const caret = focused ? ctx.document.activeElement.selectionStart : null
  clear(ctx, root)
  renderGauges(ctx, view.totals)

  const shown = filteredFeatures(ctx)
  const body = el(ctx, 'tbody')
  for (const feature of shown) body.appendChild(featureRow(ctx, feature, onOpenFeature))

  root.appendChild(el(ctx, 'div', { cls: 'sect' }, [
    el(ctx, 'div', { cls: 'sect-hd' }, [
      el(ctx, 'h2', { text: 'All features' }),
      el(ctx, 'span', { cls: 'cnt', text: boardCount(ctx, view, shown) }),
    ]),
    filterBar(ctx, onOpenFeature, onOpenRun),
    featureTable(ctx, view, shown, body),
    boardLegend(ctx),
  ]))

  const panel = annotationPanel(ctx, onOpenRun)
  if (panel) root.appendChild(panel)

  if (focused) {
    const box = root.querySelector('.filt-in')
    if (box) { box.focus(); box.setSelectionRange(caret, caret) }
  }
}
