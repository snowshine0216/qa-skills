import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const html = readFileSync(new URL('../../../lib/dashboard/assets/index.html', import.meta.url), 'utf8')

it('exposes only independent view and unavailable Sync calendar controls', () => {
  const dom = new JSDOM(html)
  const document = dom.window.document

  expect([...document.querySelectorAll('input[type="date"]')].map(input => input.id))
    .toEqual(['syncStart', 'syncEnd', 'start', 'end'])
  expect(document.querySelectorAll('[data-period], #previous, #next, #period, #date')).toHaveLength(0)
  expect(document.getElementById('sync-action')).toMatchObject({ disabled: true })
  expect(document.getElementById('sync-explanation').textContent)
    .toContain('Source synchronization is not installed yet (#1152)')
})
