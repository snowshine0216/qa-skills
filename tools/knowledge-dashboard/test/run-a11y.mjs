#!/usr/bin/env node
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { startServer } from '../server.mjs'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { assertMainOwnedPath, createDashboardRoots } from '../lib/dashboardRoots.mjs'

const index = process.argv.indexOf('--output')
const mainEvidenceIndex = process.argv.indexOf('--main-evidence')
const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const defaultOutput = resolveAuthoritativeOutputPath(mainRoot, 'verification', 'confluence-corpus', 's7', 'a11y.json')
const output = mainEvidenceIndex !== -1
  ? resolveAuthoritativeOutputPath(mainRoot, 'verification', process.argv[mainEvidenceIndex + 1])
  : index === -1 ? defaultOutput : assertMainOwnedPath(mainRoot, resolve(process.argv[index + 1]))
const stateRoot = join(dirname(output), '.a11y-state')
const roots = Object.freeze({
  ...createDashboardRoots({ codeRoot: repoRoot, mainRoot }),
  stateRoot,
  syncRoot: join(stateRoot, 'sync'),
})
const server = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
const baseUrl = `http://127.0.0.1:${server.address().port}`
const views = ['Overview', 'Release inventory', 'Knowledge artifacts', 'Reviews', 'Glossary', 'Journey', 'Sync runs', 'Evaluation', 'Retrieval lab', 'Feedback', 'Usage & Introduction']
const themes = {
  dark: { accessibleName: 'Switch to white theme', pressed: 'false' },
  light: { accessibleName: 'Switch to black theme', pressed: 'true' },
}

const inspectView = (page, theme, view, expected) => page.evaluate(({ theme, view, expected }) => {
  const themeButton = document.querySelector('[data-action="theme"]')
  const unnamedButtons = [...document.querySelectorAll('button')].filter(node => !node.textContent.trim() && !node.getAttribute('aria-label'))
  const unlabeledInputs = [...document.querySelectorAll('input, textarea, select')].filter(node => !node.labels?.length && !node.getAttribute('aria-label'))
  const imagesWithoutAlt = [...document.querySelectorAll('img')].filter(node => !node.hasAttribute('alt'))
  const mainCount = document.querySelectorAll('main').length
  const rootTheme = document.documentElement.dataset.theme
  const accessibleName = themeButton?.getAttribute('aria-label') ?? ''
  const pressed = themeButton?.getAttribute('aria-pressed') ?? ''
  const overflowPx = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
  const overflowElements = overflowPx ? [...document.querySelectorAll('main *')]
    .map(node => ({ node, rect: node.getBoundingClientRect() }))
    .filter(({ rect }) => rect.right > document.documentElement.clientWidth + 1)
    .sort((left, right) => right.rect.right - left.rect.right).slice(0, 5)
    .map(({ node, rect }) => ({ selector: `${node.tagName.toLowerCase()}.${node.className}`, right: Math.round(rect.right), text: node.textContent.trim().slice(0, 60) })) : []
  const violations = [
    ...unnamedButtons.map(() => ({ impact: 'serious', rule: 'button-name' })),
    ...unlabeledInputs.map(() => ({ impact: 'serious', rule: 'label' })),
    ...imagesWithoutAlt.map(() => ({ impact: 'critical', rule: 'image-alt' })),
    ...(mainCount === 1 ? [] : [{ impact: 'serious', rule: 'main-landmark' }]),
    ...(rootTheme === theme ? [] : [{ impact: 'serious', rule: 'root-theme' }]),
    ...(accessibleName === expected.accessibleName ? [] : [{ impact: 'serious', rule: 'theme-button-name' }]),
    ...(pressed === expected.pressed ? [] : [{ impact: 'serious', rule: 'theme-button-state' }]),
    ...(overflowPx <= 1 ? [] : [{ impact: 'serious', rule: 'horizontal-overflow' }]),
  ]
  return { theme, view, main_count: mainCount, theme_control: { accessible_name: accessibleName, pressed }, narrow_overflow_px: overflowPx, overflow_elements: overflowElements, violations }
}, { theme, view, expected })

try {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 768, height: 900 }, reducedMotion: 'reduce' })
  await page.goto(baseUrl)
  await page.getByRole('heading', { name: '26.08 knowledge inventory' }).waitFor()
  const results = []
  for (const [theme, expected] of Object.entries(themes)) {
    await page.evaluate(({ theme }) => localStorage.setItem('qa-knowledge-dashboard-theme', theme), { theme })
    await page.reload()
    await page.getByRole('heading', { name: '26.08 knowledge inventory' }).waitFor()
    for (const view of views) {
      await page.getByRole('button', { name: view, exact: true }).click()
      results.push(await inspectView(page, theme, view, expected))
    }
  }
  await browser.close()
  const serious = results.flatMap(result => result.violations).filter(item => ['serious', 'critical'].includes(item.impact))
  const narrowOverflow = Math.max(...results.map(result => result.narrow_overflow_px))
  const report = { schema_version: 1, views: results, serious_or_critical: serious.length, narrow_overflow_px: narrowOverflow, valid: serious.length === 0 }
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))
  if (!report.valid) process.exitCode = 1
} finally {
  await new Promise(resolveClose => server.close(resolveClose))
}
