import { $, clear, el } from './dom.mjs'
import { setLiveRefreshActive } from './live-refresh.mjs'

export function readFiltersFromUrl(ctx) {
  const params = new URLSearchParams(ctx.window.location.search)
  const many = (key) => (params.get(key) || '').split(',').map((value) => value.trim()).filter(Boolean)
  ctx.transition({ filters: { feature: (params.get('feature') || '').trim(), skills: many('skill'), statuses: many('status') } })
}

export function writeFiltersToUrl(ctx) {
  const params = new URLSearchParams()
  if (ctx.state.filters.feature) params.set('feature', ctx.state.filters.feature)
  if (ctx.state.filters.skills.length) params.set('skill', ctx.state.filters.skills.join(','))
  if (ctx.state.filters.statuses.length) params.set('status', ctx.state.filters.statuses.join(','))
  const query = params.toString()
  ctx.window.history.replaceState(null, '', ctx.window.location.pathname + (query ? '?' + query : '') + ctx.window.location.hash)
}

export const ticket = (ctx) => ctx.transition((state) => ({ ...state, nav: state.nav + 1 })).nav

export const current = (ctx, issued) => issued === ctx.state.nav

export function show(ctx, level) {
  const priorLevel = ctx.state.level
  const priorScroll = Number.isFinite(ctx.window.scrollY) ? ctx.window.scrollY : 0
  const next = ctx.transition((state) => ({
    ...state,
    level,
    scrollByLevel: { ...state.scrollByLevel, [priorLevel]: priorScroll },
  }))
  for (const id of ['L0', 'L1', 'L2', 'L3']) $(ctx, id).classList.toggle('hidden', Number(id[1]) !== level)
  setLiveRefreshActive(ctx, level === 2)
  ctx.window.scrollTo(0, next.scrollByLevel[level] || 0)
  renderCrumbs(ctx)
}

export function renderCrumbs(ctx) {
  const bar = $(ctx, 'crumbs')
  clear(ctx, bar)
  bar.appendChild(el(ctx, 'span', { cls: 'lvl', text: 'L' + ctx.state.level }))
  const step = (label, level, active) => active
    ? el(ctx, 'span', { cls: 'here', text: label })
    : el(ctx, 'button', { text: label, on: { click: () => show(ctx, level) } })

  bar.appendChild(step('all features', 0, ctx.state.level === 0))
  if (ctx.state.timeline) {
    // The aggregate view has no single `skill`, so the crumb is the feature key
    // alone. A per-skill track keeps its `skill / feature` label, because there
    // the skill is the thing that narrowed the view and hiding it would make
    // the two views indistinguishable in the breadcrumb.
    const label = ctx.state.timeline.skill ? ctx.state.timeline.skill + ' / ' + ctx.state.timeline.feature : ctx.state.timeline.feature
    bar.appendChild(el(ctx, 'span', { cls: 'sep', text: '›' }))
    bar.appendChild(step(label, 1, ctx.state.level === 1))
  }
  if (ctx.state.detail) {
    bar.appendChild(el(ctx, 'span', { cls: 'sep', text: '›' }))
    bar.appendChild(step(ctx.state.detail.run.run_id, 2, ctx.state.level === 2))
  }
  if (ctx.state.level === 3) {
    bar.appendChild(el(ctx, 'span', { cls: 'sep', text: '›' }))
    bar.appendChild(el(ctx, 'span', { cls: 'here', text: 'artifact' }))
  }
}
