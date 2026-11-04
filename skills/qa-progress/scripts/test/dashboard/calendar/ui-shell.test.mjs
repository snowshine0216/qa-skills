import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const html = readFileSync(new URL('../../../lib/dashboard/assets/index.html', import.meta.url), 'utf8')

it('exposes independent view and locally initialized Sync range controls', () => {
  const dom = new JSDOM(html)
  const document = dom.window.document

  // M5 (D2 reverses the Oct 27 date-inputs-only rule): one range control per range; the dates live in
  // hidden inputs. The retired period/date navigation stays gone.
  expect(document.querySelectorAll('input[type="date"]')).toHaveLength(0)
  expect([...document.querySelectorAll('input[type="hidden"]')].map(input => input.id))
    .toEqual(['syncStart', 'syncEnd', 'start', 'end'])
  expect(['sync-range', 'view-range', 'view-prev', 'view-next'].map(id => document.getElementById(id)?.tagName))
    .toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON'])
  expect(document.querySelectorAll('[data-period], #previous, #next, #period, #date')).toHaveLength(0)
  expect(document.getElementById('sync-action')).toMatchObject({ disabled: true })
  expect(document.getElementById('sync-explanation').textContent)
    .toContain('Retained local evidence')
})
