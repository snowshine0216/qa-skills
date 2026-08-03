#!/usr/bin/env node
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { startServer } from '../server.mjs'

const index = process.argv.indexOf('--output')
const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const output = resolve(index === -1 ? join(repoRoot, 'output', 'verification', 'confluence-corpus', 's7', 'a11y.json') : process.argv[index + 1])
const server = await startServer({ repoRoot, stateRoot: join(dirname(output), '.a11y-state'), port: 0, syncMode: 'fixture' })
const baseUrl = `http://127.0.0.1:${server.address().port}`
const views = ['Overview', 'Release inventory', 'Knowledge artifacts', 'Evaluation', 'Retrieval lab', 'Feedback']

try {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await page.goto(baseUrl)
  await page.getByRole('heading', { name: '26.08 knowledge inventory' }).waitFor()
  const results = []
  for (const view of views) {
    await page.getByRole('button', { name: view }).click()
    const violations = await page.evaluate(() => {
      const unnamedButtons = [...document.querySelectorAll('button')].filter(node => !node.textContent.trim() && !node.getAttribute('aria-label'))
      const unlabeledInputs = [...document.querySelectorAll('input, textarea, select')].filter(node => !node.labels?.length && !node.getAttribute('aria-label'))
      const imagesWithoutAlt = [...document.querySelectorAll('img')].filter(node => !node.hasAttribute('alt'))
      const mainMissing = document.querySelectorAll('main').length !== 1
      return [
        ...unnamedButtons.map(() => ({ impact: 'serious', rule: 'button-name' })),
        ...unlabeledInputs.map(() => ({ impact: 'serious', rule: 'label' })),
        ...imagesWithoutAlt.map(() => ({ impact: 'critical', rule: 'image-alt' })),
        ...(mainMissing ? [{ impact: 'serious', rule: 'main-landmark' }] : []),
      ]
    })
    results.push({ view, violations })
  }
  await page.setViewportSize({ width: 768, height: 900 })
  await page.getByRole('button', { name: 'Release inventory' }).click()
  const narrowOverflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth))
  await browser.close()
  const serious = results.flatMap(result => result.violations).filter(item => ['serious', 'critical'].includes(item.impact))
  const report = { schema_version: 1, views: results, serious_or_critical: serious.length, narrow_overflow_px: narrowOverflow, valid: serious.length === 0 && narrowOverflow <= 1 }
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))
  if (!report.valid) process.exitCode = 1
} finally {
  await new Promise(resolveClose => server.close(resolveClose))
}
