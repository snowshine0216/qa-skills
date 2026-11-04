import { expect, test } from 'vitest'
import { readFileSync, rmSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { serveWarnings } from '../../../lib/dashboard/serve-warnings.mjs'
import { FEATURE_SETUP_ACTION } from '../../../lib/dashboard/feature-execution/capability.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { localFixture, catalog } from '../sync/fixtures/local.mjs'

const assets = new URL('../../../lib/dashboard/assets/', import.meta.url)
const setup = [{ id: 'local-feature-execution', reason: 'FEATURE_UNCONFIGURED', action: FEATURE_SETUP_ACTION }]

test('M1 serve warns when QA_PLANS_ROOT is unset, and only then', () => {
  expect(serveWarnings({ feature: null })).toEqual([`Feature evidence unavailable: QA_PLANS_ROOT is unset. ${FEATURE_SETUP_ACTION}`])
  expect(serveWarnings({ feature: { root: '/qa-plans' } })).toEqual([])
  expect(FEATURE_SETUP_ACTION).toContain('QA_PLANS_ROOT')
})

test('M1 the calendar response carries the setup steps of unavailable sources', async () => {
  const f = localFixture()
  catalog(f, [])
  const { server, url } = await startServer({ ...f, port: 0, sync: {} })
  try {
    const body = await (await fetch(`${url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json()
    expect(body.setup).toContainEqual(setup[0])
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
})

test('M1 the Feature card and panel show the QA_PLANS_ROOT setup step', () => {
  const dom = new JSDOM('<section id="feature-range"></section>', { runScripts: 'outside-only' })
  try {
    for (const path of ['render.js', 'feature-execution/view.js']) dom.window.eval(readFileSync(new URL(path, assets), 'utf8'))
    const view = dom.window.qaFeatureView
    const card = dom.window.document.createElement('div')
    card.innerHTML = view.card(null, setup)
    expect(card.querySelector('[data-setup="local-feature-execution"]').textContent).toContain('QA_PLANS_ROOT')
    expect(view.card(null, [])).not.toContain('data-setup')
    const empty = { status: 'unknown', reason: 'COVERAGE_UNPROVEN', recorded: null, finished: null, inProgress: null,
      runs: { eligible: 0, finished: 0, running: 0, paused: 0 }, executions: [], exclusions: [] }
    view.render({ span: empty, days: [] }, dom.window.document, true, setup)
    expect(dom.window.document.querySelector('#feature-range [data-setup]').textContent).toContain('QA_PLANS_ROOT')
  } finally { dom.window.close() }
})
