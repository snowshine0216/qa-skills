import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'
import { STAGE6_JOURNEYS } from '../../lib/stageTrust/registry.mjs'
import { DIRECTORY, OPERATOR_VERSION, XUYIN } from './fixtures.mjs'

export const CAPTURE_DIR = resolve(process.env.CDT_BROWSER_OUTPUT_DIR ?? 'output/playwright/customer-defect-triage')
export const ACCESSIBILITY_PATH = resolve(CAPTURE_DIR, 'accessibility.json')
export const COLUMNS = Object.freeze([
  'Issue / company', 'Key / project', 'Priority / status', 'Current assignee', 'Latest comment',
  'Last update', 'AI proposal', 'Action',
])
export const SUMMARIES = Object.freeze([
  'Escalated', 'Unscheduled · AI proposed', 'Unscheduled · Needs human review', 'No progress ≥14 days',
])

export const scans = []

export const capturePath = (journey) => resolve(CAPTURE_DIR, `${journey}.png`)

export const prepareCaptureDir = () => mkdir(CAPTURE_DIR, { recursive: true })

export const recordOperator = async (page, accountId = XUYIN) => {
  await page.addInitScript(({ id, version }) => {
    localStorage.setItem('customer-defect-triage.recorded-operator.v1', JSON.stringify({
      accountId: id,
      operatorDirectoryVersion: version,
    }))
  }, { id: accountId, version: OPERATOR_VERSION })
}

export const fillAssignDialog = async (page, { actor, target, reason = 'capacity', note = 'capacity handoff' } = {}) => {
  const dialog = page.locator('#assign-dialog')
  await expect(dialog).toBeVisible()
  if (actor) await dialog.getByLabel('Acting as').selectOption(actor)
  if (target) await dialog.getByLabel('Assign to').selectOption(target)
  if (reason) await dialog.getByLabel('Reason').selectOption(reason)
  if (note != null) await dialog.getByLabel('Note').fill(note)
  return dialog
}

export const openView = async (page, url, path = '/') => {
  await page.goto(new URL(path, url).href, { waitUntil: 'domcontentloaded' })
}

export const capture = async (page, journey) => {
  await page.screenshot({ path: capturePath(journey), fullPage: true })
}

export const scanAxe = async (page, journey) => {
  const results = await new AxeBuilder({ page }).analyze()
  scans.push({
    journey,
    scanId: `${journey}-axe`,
    violations: results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact ?? null,
      nodes: violation.nodes.length,
    })),
  })
  const serious = results.violations.filter((item) => item.impact === 'serious' || item.impact === 'critical')
  expect(serious, serious.map((item) => item.id).join(', ')).toEqual([])
}

export const finishJourney = async (page, journey) => {
  await capture(page, journey)
  await scanAxe(page, journey)
}

export const assertNoClip = async (page) => {
  const metrics = await page.evaluate(() => ({
    doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    body: [document.body.scrollWidth, document.body.clientWidth],
  }))
  expect(metrics.doc[0]).toBeLessThanOrEqual(metrics.doc[1] + 1)
  expect(metrics.body[0]).toBeLessThanOrEqual(metrics.body[1] + 1)
}

export const assertVisibleText = async (locator, text) => {
  const node = locator.locator('.issue-key, .category, [data-grid-header] span').getByText(text, { exact: true }).first()
  const fallback = locator.getByText(text, { exact: true }).first()
  const target = await node.count() ? node : fallback
  await expect(target).toBeVisible()
  const box = await target.boundingBox()
  expect(box?.width ?? 0).toBeGreaterThan(0)
  expect(box?.height ?? 0).toBeGreaterThan(0)
}

export const assertColumns = async (page) => {
  for (const label of COLUMNS) await assertVisibleText(page.locator('[data-grid-header]'), label)
}

export const assertSummaries = async (page) => {
  for (const label of SUMMARIES) await expect(page.locator(`[data-summary="${label}"]`)).toBeVisible()
}

export const assertKeyboardFocus = async (page) => {
  const qe = page.locator('form.filters select[name="qe"]')
  await qe.focus()
  await expect(qe).toBeFocused()
  const outline = await qe.evaluate((node) => {
    const style = getComputedStyle(node)
    return `${style.outlineStyle} ${style.outlineWidth} ${style.boxShadow}`
  })
  expect(outline === 'none 0px none' || outline.includes('none 0px none')).toBe(false)
}

export const assertNewTabLink = async (page, key) => {
  const link = page.locator(`[data-issue="${key}"] a[href*="/browse/${key}"]`).first()
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAccessibleName(new RegExp(`${key}.*new tab`, 'i'))
}

export const operatorName = () => DIRECTORY.operators.find((row) => row.accountId === XUYIN).displayName

export const writeAccessibility = async () => {
  const { writeFile } = await import('node:fs/promises')
  const ordered = STAGE6_JOURNEYS.map((journey) => scans.find((scan) => scan.journey === journey))
    .filter(Boolean)
  await mkdir(dirname(ACCESSIBILITY_PATH), { recursive: true })
  await writeFile(resolve(CAPTURE_DIR, 'bi-accessibility.json'), `${JSON.stringify({
    schemaVersion: 'customer-defect-triage/playwright-axe-scans/v1',
    scans: scans.filter((scan) => scan.journey.startsWith('bi-normal-') || scan.journey.startsWith('others-')),
  }, null, 2)}\n`)
  await writeFile(ACCESSIBILITY_PATH, `${JSON.stringify({
    schemaVersion: 'customer-defect-triage/playwright-axe-scans/v1',
    scans: ordered,
  }, null, 2)}\n`)
}
