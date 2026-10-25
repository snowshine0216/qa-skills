import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { expect, test } from 'vitest'
import { writeDailyReport } from '../../lib/daily/report.mjs'
import { syntheticDailyReport } from './fixtures/report.mjs'
import { space } from './fixtures/space.mjs'
import { join } from 'node:path'

test.each(['confirmation.json', 'javascript:alert(1)', 'https://outside.invalid/backlog', '//outside.invalid', '../outside.json'])(
  'backlog count links only to the saved local confirmation JSON for reference %s', async reference => {
    const s = space()
    let dom
    try {
      const original = syntheticDailyReport()
      const report = { ...original, confirmation: { ...original.confirmation, backlog: { count: 2, items: [], reference } } }
      const result = await writeDailyReport({ report, reportDir: join(s.root, 'reports') })
      dom = new JSDOM(await readFile(result.htmlPath, 'utf8'), { runScripts: 'outside-only' })
      dom.window.eval(await readFile(result.assetPaths[1], 'utf8'))
      const anchor = dom.window.document.querySelector('.backlog a')
      expect(anchor).not.toBeNull()
      expect(anchor.getAttribute('href')).toBe('confirmation.json')
      expect(anchor.textContent).toBe('2 historical pending items')
      expect(dom.window.document.querySelector('.backlog').textContent).toBe('Separate backlog: 2 historical pending items')
      expect(dom.window.document.querySelectorAll('a')).toHaveLength(1)
    } finally { dom?.window.close(); s.cleanup() }
  },
)

test('reporter instructions identify the exact saved confirmation JSON and report ZIP paths', async () => {
  const text = await readFile(new URL('../../../references/daily-reporter.md', import.meta.url), 'utf8')
  expect(text).toContain('`reports/confirmation.json`')
  expect(text).toContain('`reports.zip`')
})
