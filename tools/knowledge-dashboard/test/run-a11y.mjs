#!/usr/bin/env node
import AxeBuilder from '@axe-core/playwright'
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { startServer } from '../server.mjs'
import { createReviewCenterFixture, seedReviewCenterStatuses } from './browser/reviewCenterFixtures.mjs'
import { seedLegacyEvaluation } from './browser/knowledgeOpsFixture.mjs'
import { reviewCenterGeometryValid, reviewCenterInteractionValid } from './a11yValidation.mjs'
import { collectReviewCenterGeometry } from './browser/reviewCenterCorrectionEvidence.mjs'
import { writeReviewCenterContactSheets } from './reviewCenterContactSheets.mjs'
const argument = name => {
  const index = process.argv.indexOf(name)
  return index === -1 ? null : process.argv[index + 1]
}
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const mainEvidence = argument('--main-evidence')
const directOutput = argument('--output')
const mainEvidenceParts = mainEvidence?.split('/').filter(Boolean) ?? []
const normalizedMainEvidence = mainEvidenceParts[0] === 'output' ? mainEvidenceParts.slice(1) : mainEvidenceParts
const output = mainEvidence
  ? resolveAuthoritativeOutputPath(mainRoot, ...normalizedMainEvidence)
  : directOutput
    ? resolve(directOutput)
    : resolveAuthoritativeOutputPath(mainRoot, 'verification', 'playwright', 'knowledge-ops', 'v1', 'a11y.json')
const destinations = ['Inventory', 'Review Center', 'Sync', 'Evaluations', 'Golden Plans', 'Retrieval lab', 'Glossary', 'Activity']
const modalStates = [
  { id: 'Artifact detail', destination: 'Inventory', selector: '.inventory-row' },
  { id: 'Review action', destination: 'Review Center', selector: '[data-review-action="approve"]' },
  { id: 'Evaluation detail', destination: 'Evaluations', selector: '.evaluation-case-row' },
  { id: 'Golden Plan detail', destination: 'Golden Plans', selector: '.golden-plan-row' },
  { id: 'Golden exact component', destination: 'Golden Plans', selector: '.golden-plan-row', nestedSelector: '[data-action="open-golden-component"]' },
]
const viewports = [{ id: 'desktop', width: 1440, height: 1000 }, { id: 'tablet', width: 1024, height: 1000 }, { id: 'mobile', width: 390, height: 844 }]
const themes = ['dark', 'light']
const fixture = await createReviewCenterFixture()
await seedLegacyEvaluation(fixture.roots.evaluationRoot)
const server = await startServer({ testRoots: fixture.roots, port: 0, syncMode: 'fixture' })
const baseUrl = `http://127.0.0.1:${server.address().port}`
const closeServer = () => new Promise(resolveClose => server.close(resolveClose))
const reviewActions = Object.freeze([
  { id: 'promote', label: 'Promote', status: 'Draft', comment: 'Promote accessibility evidence.' },
  { id: 'approve', label: 'Approve', status: 'Needs review', comment: 'Approve accessibility evidence.' },
  { id: 'request-changes', label: 'Request changes', status: 'Needs review', comment: 'Request changes accessibility evidence.' },
  { id: 'reject', label: 'Reject', status: 'Needs review', comment: 'Reject accessibility evidence.' },
  { id: 'feedback', label: 'Feedback', status: 'Needs review', comment: 'Feedback accessibility evidence.' },
])
const focusableSelector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const analyze = async (page, viewport, theme, state, kind) => {
  const analysis = await new AxeBuilder({ page }).analyze()
  const violations = analysis.violations.map(item => ({ id: item.id, impact: item.impact, targets: item.nodes.flatMap(node => node.target) }))
  const seriousOrCritical = violations.filter(item => ['serious', 'critical'].includes(item.impact))
  const overflowPx = await page.evaluate(() => {
    const documentOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const dialogOverflow = [...document.querySelectorAll('[role="dialog"]')]
      .reduce((maximum, dialog) => Math.max(maximum, dialog.scrollWidth - dialog.clientWidth), 0)
    return Math.max(documentOverflow, dialogOverflow)
  })
  const targets = await page.locator("button, input:not([type='checkbox']):not([type='radio']), select, textarea, label:has(input[type='checkbox']), label:has(input[type='radio'])").evaluateAll(buttons => buttons.filter(button => {
    const style = getComputedStyle(button)
    return style.visibility !== 'hidden' && style.display !== 'none'
  }).map(button => {
    const rect = button.getBoundingClientRect()
    return { width: rect.width, height: rect.height, valid: rect.width >= 44 && rect.height >= 44 }
  }))
  return { viewport: viewport.id, theme, state, kind, violations, serious_or_critical: seriousOrCritical, horizontal_overflow_px: overflowPx, targets }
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
const resetReviewFixture = async () => {
  await fixture.resetReviewCenterState()
  const artifacts = await (await fetch(`${baseUrl}/api/artifacts`)).json()
  await seedReviewCenterStatuses(fixture, artifacts.artifacts)
}
const openReviewAction = async (page, action) => {
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption({ label: action.status })
  const trigger = page.getByRole('button', { name: action.label, exact: true }).first()
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  return { trigger, dialog }
}
const isFocused = locator => locator.evaluate(node => document.activeElement === node)
const inspectReviewAction = async (browser, action) => {
  await resetReviewFixture()
  const context = await browser.newContext({ viewport: viewports[0] })
  const page = await context.newPage()
  const { trigger, dialog } = await openReviewAction(page, action)
  const field = dialog.getByRole('textbox', { name: 'Required operator comment' })
  const first = dialog.locator(focusableSelector).first()
  const last = dialog.locator(focusableSelector).last()
  const initialTextareaFocus = await isFocused(field)
  await first.focus()
  await page.keyboard.press('Shift+Tab')
  const reverseWrap = await isFocused(last)
  await last.focus()
  await page.keyboard.press('Tab')
  const forwardWrap = await isFocused(first)
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  const closeReturnsToTrigger = await isFocused(trigger).catch(() => false)
  await context.close()
  return { initial_textarea_focus: initialTextareaFocus, reverse_wrap: reverseWrap,
    forward_wrap: forwardWrap, close_returns_to_trigger: closeReturnsToTrigger }
}
const inspectSuccessfulReviewAction = async browser => {
  await resetReviewFixture()
  const context = await browser.newContext({ viewport: viewports[0] })
  const page = await context.newPage()
  const action = reviewActions[0]
  const status = page.locator('.notice[role="status"]')
  const initialStatusRegionCount = await status.count()
  const { dialog } = await openReviewAction(page, action)
  await dialog.getByRole('textbox', { name: 'Required operator comment' }).fill(action.comment)
  await dialog.locator('[data-action="confirm-review-action"]').click()
  await status.waitFor()
  const announcements = await status.allTextContents()
  const meaningfulDynamicAnnouncements = announcements.filter(text => /durable action result/i.test(text)).length
  const close = page.getByRole('button', { name: 'Dismiss message' })
  await close.focus()
  const bannerCloseFocused = await isFocused(close)
  await page.keyboard.press('Enter')
  const keyboardBannerClose = await status.count() === 0
  await context.close()
  return { action: action.id, initial_status_region_count: initialStatusRegionCount,
    status_region_count: announcements.length, meaningful_dynamic_announcements: meaningfulDynamicAnnouncements,
    banner_close_focused: bannerCloseFocused, keyboard_banner_close: keyboardBannerClose }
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
  const actionInteractions = {}
  for (const action of reviewActions) actionInteractions[action.id] = await inspectReviewAction(browser, action)
  const interaction = { actions: actionInteractions, success: await inspectSuccessfulReviewAction(browser) }
  const geometry = []
  for (const viewport of viewports) for (const theme of themes) {
    geometry.push(await collectReviewCenterGeometry({
      browser, baseUrl, resetReviewFixture,
      productionArtifactId: fixture.productionLengthArtifact.artifact_id,
      viewport, theme,
    }))
  }
  const contactSheets = await writeReviewCenterContactSheets({ browser, baseUrl, outputRoot: dirname(output), viewports, themes, resetReviewFixture, makeDraftStale: fixture.makeDraftStale })
  await fixture.assertImmutableStaging()
  await browser.close()
  const violationCount = results.reduce((total, result) => total + result.serious_or_critical.length, 0)
  const totalViolationCount = results.reduce((total, result) => total + result.violations.length, 0)
  const overflowPx = Math.max(...results.map(result => result.horizontal_overflow_px))
  const undersizedTargetCount = results.flatMap(result => result.targets).filter(target => !target.valid).length
  const interactionValid = reviewCenterInteractionValid(interaction)
  const geometryValid = reviewCenterGeometryValid(geometry)
  const report = { schema_version: 6, checked_states: results.length, serious_or_critical: violationCount, total_violations: totalViolationCount, maximum_horizontal_overflow_px: overflowPx, undersized_target_count: undersizedTargetCount, review_center_interactions: interaction, interaction_valid: interactionValid, review_center_geometry: geometry, geometry_valid: geometryValid, contact_sheets: contactSheets, valid: totalViolationCount === 0 && overflowPx <= 1 && undersizedTargetCount === 0 && interactionValid && geometryValid, results }
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify({ output, checked_states: report.checked_states, total_violations: totalViolationCount, serious_or_critical: violationCount, maximum_horizontal_overflow_px: overflowPx, undersized_target_count: undersizedTargetCount, row_layout_failures: geometry.filter(item => !item.row_containment_valid).length, dialog_layout_failures: geometry.filter(item => !item.dialog_layout_valid).length, maximum_heading_close_overlap_px: Math.max(...geometry.map(item => item.heading_close_overlap_px)), valid: report.valid }, null, 2))
  if (!report.valid) process.exitCode = 1
} finally {
  await closeServer()
  await fixture.dispose()
}
