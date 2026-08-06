#!/usr/bin/env node
import AxeBuilder from '@axe-core/playwright'
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { startServer } from '../server.mjs'
import { createKnowledgeOpsFixture, seedLegacyEvaluation } from './browser/knowledgeOpsFixture.mjs'

const argument = name => {
  const index = process.argv.indexOf(name)
  return index === -1 ? null : process.argv[index + 1]
}

const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const mainEvidence = argument('--main-evidence')
const directOutput = argument('--output')
const output = mainEvidence
  ? resolveAuthoritativeOutputPath(mainRoot, 'verification', mainEvidence)
  : directOutput
    ? resolve(directOutput)
    : resolveAuthoritativeOutputPath(mainRoot, 'verification', 'playwright', 'knowledge-ops', 'v1', 'a11y.json')
const destinations = ['Inventory', 'Sync', 'Evaluations', 'Golden Plans', 'Retrieval lab', 'Activity']
const modalStates = [
  { id: 'Artifact detail', destination: 'Inventory', selector: '.inventory-row' },
  { id: 'Evaluation detail', destination: 'Evaluations', selector: '.evaluation-case-row' },
  { id: 'Golden Plan detail', destination: 'Golden Plans', selector: '.golden-plan-row' },
  { id: 'Golden exact component', destination: 'Golden Plans', selector: '.golden-plan-row', nestedSelector: '[data-action="open-golden-component"]' },
]
const viewports = [{ id: 'desktop', width: 1440, height: 1000 }, { id: 'mobile', width: 390, height: 844 }]
const themes = ['dark', 'light']
const fixture = await createKnowledgeOpsFixture()
await seedLegacyEvaluation(fixture.roots.evaluationRoot)
const server = await startServer({ testRoots: fixture.roots, port: 0, syncMode: 'fixture' })
const baseUrl = `http://127.0.0.1:${server.address().port}`
const closeServer = () => new Promise(resolveClose => server.close(resolveClose))

const analyze = async (page, viewport, theme, state, kind) => {
  const analysis = await new AxeBuilder({ page }).analyze()
  const violations = analysis.violations
    .filter(item => ['serious', 'critical'].includes(item.impact))
    .map(item => ({ id: item.id, impact: item.impact, targets: item.nodes.flatMap(node => node.target) }))
  const overflowPx = await page.evaluate(() => {
    const documentOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const dialogOverflow = [...document.querySelectorAll('[role="dialog"]')]
      .reduce((maximum, dialog) => Math.max(maximum, dialog.scrollWidth - dialog.clientWidth), 0)
    return Math.max(documentOverflow, dialogOverflow)
  })
  return { viewport: viewport.id, theme, state, kind, serious_or_critical: violations, horizontal_overflow_px: overflowPx }
}

const inspectDestination = async (browser, viewport, theme, destination) => {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.addInitScript(selected => localStorage.setItem('qa-knowledge-dashboard-theme', selected), theme)
  await page.goto(baseUrl)
  await page.getByRole('heading', { name: 'Knowledge inventory' }).waitFor()
  await page.getByRole('button', { name: destination, exact: true }).click()
  const result = await analyze(page, viewport, theme, destination, 'destination')
  await context.close()
  return result
}

const inspectModal = async (browser, viewport, theme, modal) => {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.addInitScript(selected => localStorage.setItem('qa-knowledge-dashboard-theme', selected), theme)
  await page.goto(baseUrl)
  await page.getByRole('heading', { name: 'Knowledge inventory' }).waitFor()
  await page.getByRole('button', { name: modal.destination, exact: true }).click()
  await page.locator(modal.selector).first().click()
  await page.getByRole('dialog').waitFor()
  if (modal.nestedSelector) {
    await page.getByRole('dialog').last().locator(modal.nestedSelector).first().click()
    await page.getByRole('dialog').last().locator('.reference-content').waitFor()
  }
  const result = await analyze(page, viewport, theme, modal.id, 'modal')
  await context.close()
  return result
}

try {
  const browser = await chromium.launch()
  const results = []
  for (const viewport of viewports) {
    for (const theme of themes) {
      for (const destination of destinations) results.push(await inspectDestination(browser, viewport, theme, destination))
      for (const modal of modalStates) results.push(await inspectModal(browser, viewport, theme, modal))
    }
  }
  await browser.close()
  const violationCount = results.reduce((total, result) => total + result.serious_or_critical.length, 0)
  const overflowPx = Math.max(...results.map(result => result.horizontal_overflow_px))
  const report = { schema_version: 2, checked_states: results.length, serious_or_critical: violationCount, maximum_horizontal_overflow_px: overflowPx, valid: violationCount === 0 && overflowPx <= 1, results }
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify({ output, checked_states: report.checked_states, serious_or_critical: violationCount, maximum_horizontal_overflow_px: overflowPx, valid: report.valid }, null, 2))
  if (!report.valid) process.exitCode = 1
} finally {
  await closeServer()
  await fixture.dispose()
}
