import { createBrowserActions } from './browser-actions.mjs'
import { showFailure } from './core/api.mjs'
import { el } from './core/dom.mjs'
import { createStateStore } from './core/state.mjs'
import { closeAnnotationPopover, repositionAnnotationPopover } from './views/annotations-popover-lifecycle.mjs'
import { boot, openHash } from './views/navigation-actions.mjs'

const REVISION_HEADER = 'x-dashboard-revision'

const revisionFrom = (browser, explicit) => {
  const candidate = explicit || browser.document.querySelector('meta[name="dashboard-revision"]')?.content
  return /^[a-f0-9]{64}$/.test(candidate || '') ? candidate : null
}

const revisionInit = (browser, revision, init = {}) => {
  if (!revision) return init
  const headers = new browser.Headers(init.headers)
  headers.set(REVISION_HEADER, revision)
  return { ...init, headers }
}

const publishActions = (browser, actions) => {
  for (const [name, action] of Object.entries(actions)) browser[name] = action
}

const dismissAssetLoadGuard = (browser) => {
  const guard = browser.document.querySelector('#asset-load-guard')
  if (guard) guard.hidden = true
}

const installListeners = (ctx) => {
  ctx.document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && ctx.state.annotationPopover) closeAnnotationPopover(ctx, { restoreFocus: true })
  })
  ctx.document.addEventListener('pointerdown', (event) => {
    const popover = ctx.state.annotationPopover
    if (!popover || popover.node.contains(event.target) || popover.anchor.contains(event.target)) return
    closeAnnotationPopover(ctx)
  })
  ctx.window.addEventListener('resize', () => repositionAnnotationPopover(ctx))
  ctx.window.addEventListener('scroll', () => repositionAnnotationPopover(ctx), true)
  ctx.window.addEventListener('hashchange', () => openHash(ctx).catch((error) => showFailure(ctx, error)))
}

const showBootFailure = (ctx, error) => {
  ctx.document.querySelector('main').appendChild(el(ctx, 'div', { cls: 'callout red' }, [
    el(ctx, 'b', { text: 'The dashboard could not load. ' }),
    String(error && error.message ? error.message : error),
  ]))
}

export function createDashboard(browser, { initialState = {}, publish = true, revision = null } = {}) {
  const store = createStateStore(initialState)
  const expectedRevision = revisionFrom(browser, revision)
  const ctx = Object.freeze({
    window: browser,
    document: browser.document,
    fetch: (input, init) => browser.fetch(input, revisionInit(browser, expectedRevision, init)),
    dashboardRevision: expectedRevision,
    get state() { return store.read() },
    transition: store.transition,
  })
  const actions = createBrowserActions(ctx)
  installListeners(ctx)
  if (publish) publishActions(browser, actions)
  dismissAssetLoadGuard(browser)
  return Object.freeze({
    actions,
    readState: store.read,
    transition: store.transition,
    start: () => boot(ctx).catch((error) => showBootFailure(ctx, error)),
  })
}

if (typeof window !== 'undefined' && window.document) createDashboard(window).start()
