import { loadOverlayItem, loadOverlayQueue, postOverlayAccept, postOverlayReview } from './overlay-api.js'
import { renderOverlayForm } from './render-overlay-form.mjs'
import { renderOverlayQueue } from './render-overlay-queue.mjs'
import { renderOverlayShell } from './render-overlay-shell.mjs'
import {
  firstQueueKey,
  initialOverlayState,
  overlayFromForm,
  withBlindRevealed,
  withError,
  withForm,
  withGroupBy,
  withItem,
  withQueue,
} from './overlay-state.mjs'

const app = document.getElementById('app')
let state = initialOverlayState()

const paint = () => {
  app.innerHTML = renderOverlayShell({
    queue: renderOverlayQueue(state.queue, state.selectedKey, state.groupBy),
    work: renderOverlayForm(state),
    groupBy: state.groupBy,
    refreshStatus: state.refreshStatus,
    fullRefreshComplete: state.fullRefreshComplete,
  })
}

const selectKey = async (key) => {
  if (!key) return
  const { body } = await loadOverlayItem(key)
  state = withItem(state, body)
  paint()
}

const loadQueue = async () => {
  const { body } = await loadOverlayQueue()
  state = withQueue(state, body)
}

const boot = async () => {
  await loadQueue()
  paint()
  await selectKey(firstQueueKey(state.queue))
}

const formOf = (formEl) => ({
  deliverySurface: String(formEl.elements.deliverySurface?.value ?? ''),
  capability: String(formEl.elements.capability?.value ?? ''),
  rcaClass: String(formEl.elements.rcaClass?.value ?? ''),
  rcaGist: String(formEl.elements.rcaGist?.value ?? ''),
  note: String(formEl.elements.note?.value ?? ''),
})

const onStamp = async (formEl) => {
  const form = formOf(formEl)
  state = withForm(state, form)
  const { response, body } = await postOverlayAccept({
    key: state.selectedKey,
    overlay: overlayFromForm(form),
    note: form.note,
  })
  if (!response.ok) {
    state = withError(state, body?.error ?? 'invalid')
    paint()
    return
  }
  new BroadcastChannel('customer-defect-trends').postMessage({ type: 'overlay-accepted' })
  await loadQueue()
  await selectKey(state.selectedKey)
}

const onFieldReview = async (button) => {
  const field = button.closest('[data-field-review]')?.getAttribute('data-field-review')
  const outcome = button.getAttribute('data-review-outcome')
  if (!field || !state.selectedKey) return
  await postOverlayReview({ key: state.selectedKey, field, outcome })
}

const onBlindJudgment = async () => {
  const judgment = app.querySelector('[data-field="blindJudgment"]')?.value ?? ''
  const { response } = await postOverlayReview({
    key: state.selectedKey,
    phase: 'blind-judgment',
    judgment,
  })
  if (!response.ok) return
  state = withBlindRevealed(state, true)
  await selectKey(state.selectedKey)
}

app.addEventListener('click', (event) => {
  const review = event.target.closest('[data-review-outcome]')
  if (review) {
    onFieldReview(review)
    return
  }
  const blind = event.target.closest('[data-blind-submit]')
  if (blind) {
    onBlindJudgment()
    return
  }
  const group = event.target.closest('[data-group]')
  if (group) {
    state = withGroupBy(state, group.getAttribute('data-group') === '1')
    paint()
    return
  }
  const key = event.target.closest('[data-overlay-key]')
  if (!key) return
  const next = key.getAttribute('data-overlay-key')
  if (next === state.selectedKey) return
  selectKey(next)
})

app.addEventListener('submit', (event) => {
  const form = event.target.closest('[data-overlay-form]')
  if (!form) return
  event.preventDefault()
  onStamp(form)
})

await boot()
