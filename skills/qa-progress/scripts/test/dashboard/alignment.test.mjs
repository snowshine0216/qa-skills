import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const html = readFileSync(new URL('../../lib/dashboard/assets/index.html', import.meta.url), 'utf8')

it('uses the accepted calendar-only production layout', () => {
  const document = new JSDOM(html).window.document
  expect(document.querySelector('h1').textContent).toBe('AI Validation Metrics')
  expect(document.querySelectorAll('[data-period], #previous, #next, #date, #stream, #search'))
    .toHaveLength(0)
  expect([...document.querySelectorAll('[name="area"]')].map(input => input.value))
    .toEqual(['rtt', 'script-fix', 'rca', 'feature-testing'])
  expect(document.getElementById('sync-action').disabled).toBe(true)
})

it('preserves the durable record correction workspace inside the calendar shell', () => {
  const document = new JSDOM(html).window.document
  expect(document.getElementById('record-list')).not.toBeNull()
  expect(document.getElementById('record-detail')).not.toBeNull()
  expect(document.getElementById('correction-reason').required).toBe(true)
  expect(document.querySelector('footer').textContent).toContain('Immutable sources')
})
