import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { LEDGER_SETUP_ACTION } from '../../../lib/attribution/metrics/ledgers.mjs'

const assets = new URL('../../../lib/dashboard/assets/', import.meta.url)
const render = span => {
  const dom = new JSDOM('<section id="quality-range"></section><section id="attribution-range"></section>', { runScripts: 'outside-only' })
  for (const path of ['render.js', 'quality/view.js']) dom.window.eval(readFileSync(new URL(path, assets), 'utf8'))
  dom.window.qaQualityView.render(null, { span }, dom.window.document, false, true)
  const node = dom.window.document.getElementById('attribution-range')
  return { node, close: () => dom.window.close() }
}

test('D4 the attribution card says "0 owner answers recorded" and shows the setup action', () => {
  const { node, close } = render({ total: 0, escaped: 0, status: 'complete', rows: [], gaps: [],
    ledgers: [{ family: 'ai-close-confirmations', state: 'not-created', answers: 0, action: LEDGER_SETUP_ACTION }] })
  try {
    const ledger = node.querySelector('[data-ledger="ai-close-confirmations"]')
    expect(ledger.textContent).toContain('AI-close owner answers')
    expect(ledger.textContent).toContain('0 owner answers recorded')
    expect(ledger.textContent).toContain('qa-progress confirm-batch')
  } finally { close() }
})

test('D4 no ledger line when every answer ledger exists', () => {
  const { node, close } = render({ total: 0, escaped: 0, status: 'complete', rows: [], gaps: [], ledgers: [] })
  try { expect(node.querySelector('[data-ledger]')).toBeNull() } finally { close() }
})
