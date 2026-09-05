import { loadOverlayItem, loadOverlayQueue, postOverlayAccept } from './overlay-api.js'
import { renderOverlayForm } from './render-overlay-form.mjs'
import { renderOverlayQueue } from './render-overlay-queue.mjs'
import { renderOverlayShell } from './render-overlay-shell.mjs'
import {
  firstQueueKey,
  initialOverlayState,
  overlayFromForm,
  withError,
  withForm,
  withItem,
  withQueue,
} from './overlay-state.mjs'

const app = document.getElementById('app')
let state = initialOverlayState()

const paint = () => {
  app.innerHTML = renderOverlayShell({
    queue: renderOverlayQueue(state.queue, state.selectedKey),
    work: renderOverlayForm(state),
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
})

const onStamp = async (formEl) => {
  const form = formOf(formEl)
  state = withForm(state, form)
  const { response, body } = await postOverlayAccept({
    key: state.selectedKey,
    overlay: overlayFromForm(form),
  })
  if (!response.ok) {
    state = withError(state, body?.error ?? 'invalid')
    paint()
    return
  }
  await loadQueue()
  await selectKey(state.selectedKey)
}

app.addEventListener('click', (event) => {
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
