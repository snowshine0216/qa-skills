import { loadBucket, loadIssue, loadManager } from './api.js'
import { renderDrawer } from './render-drawer.mjs'
import { renderRank } from './render-rank.mjs'
import { renderRca } from './render-rca.mjs'
import { renderRelease } from './render-release.mjs'
import { renderShell } from './render-shell.mjs'
import { renderStrip } from './render-strip.mjs'
import {
  clickFromMark, closeDrawer, initialState, openBucket, openIssue, withDrawerView, withExpanded, withSplit,
} from './state.mjs'

const app = document.getElementById('app')
let projection = null
let state = initialState()

const paint = () => {
  if (!projection) return
  app.innerHTML = renderShell({
    strip: renderStrip(projection.strip),
    split: state.split,
    ranks: [
      renderRank('deliverySurface', 'Delivery surface', projection.rankings.deliverySurface, state),
      renderRank('capability', 'Capability', projection.rankings.capability, state),
      renderRank('customer', 'Customer', projection.rankings.customer, state),
    ].join(''),
    releases: [
      renderRelease('calendar', 'Calendar-shaped Defect Release', projection.releases.calendar, state.split, projection.releases.caption),
      renderRelease('standing', 'Standing Defect Release', projection.releases.standing, state.split, projection.releases.caption),
    ].join(''),
    rca: renderRca(projection.rca, state.split),
    drawer: renderDrawer(state.drawer),
  })
}

const load = async () => {
  const { body } = await loadManager()
  projection = body
  paint()
}

const onClick = async (event) => {
  const split = event.target.closest('[data-split-choice]')
  if (split) {
    state = withSplit(state, split.getAttribute('data-split-choice'))
    paint()
    return
  }
  const more = event.target.closest('[data-expand]')
  if (more) {
    const overlay = more.getAttribute('data-expand')
    state = withExpanded(state, overlay, !state.expanded[overlay])
    paint()
    return
  }
  if (event.target.closest('[data-drawer-close]')) {
    state = closeDrawer(state)
    paint()
    return
  }
  if (event.target.closest('[data-drawer-back]')) {
    state = openBucket(
      state,
      state.drawer.click,
      state.drawer.rows,
      state.drawer.customers,
      state.drawer.reason,
    )
    paint()
    return
  }
  const view = event.target.closest('[data-drawer-view-choice]')
  if (view) {
    state = withDrawerView(state, view.getAttribute('data-drawer-view-choice'))
    paint()
    return
  }
  const key = event.target.closest('[data-issue-key]')
  if (key) {
    const { body } = await loadIssue(key.getAttribute('data-issue-key'))
    state = openIssue(state, body)
    paint()
    return
  }
  const mark = event.target.closest('button[data-click]')
  if (!mark) return
  const click = clickFromMark(mark.dataset, state.split)
  const { body } = await loadBucket(click)
  state = openBucket(state, click, body.rows ?? [], body.customers ?? [], body.reason ?? null)
  paint()
}

app.addEventListener('click', (event) => {
  onClick(event)
})
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !state.drawer.open) return
  state = closeDrawer(state)
  paint()
})
await load()
