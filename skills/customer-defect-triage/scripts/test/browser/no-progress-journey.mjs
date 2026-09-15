import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { resolveMainWorktreeRoot } from '../../../../../lib/env.mjs'
import { formatFreshness } from '../../../static/format-freshness.mjs'
import { assertColumns, COLUMNS } from './journeys.mjs'
import {
  EMPTY_OLD_KEY, EXCLUDED_NO_PROGRESS_KEYS, NO_PROGRESS_AS_OF, NO_PROGRESS_EXACT_14,
  NO_PROGRESS_EXPLANATION, NO_PROGRESS_RECENT_UPDATE, OLD_COMMENT_KEY,
} from './no-progress-fixtures.mjs'

export const noProgressEvidenceDir = () => join(
  resolveMainWorktreeRoot({ allowFallback: true }),
  'output/playwright/customer-defect-triage/no-progress-comments',
)

export const captureNoProgressEvidence = async (page, name) => {
  const dir = noProgressEvidenceDir()
  await mkdir(dir, { recursive: true })
  await page.screenshot({ path: join(dir, name), fullPage: true })
}

export const clickNoProgressMetric = async (page) => {
  const metric = page.locator('[data-summary="No progress ≥14 days"] a[data-view-link="no-progress"]')
  const [request] = await Promise.all([
    page.waitForRequest((item) => {
      const url = new URL(item.url())
      return url.pathname === '/api/triage' && url.searchParams.get('view') === 'no-progress'
    }),
    metric.click(),
  ])
  return request
}

const updateCell = (page, key) => page.locator(`[data-issue="${key}"] [data-field="update"]`)

export const assertOldCommentLastUpdate = async (page) => {
  const cell = updateCell(page, OLD_COMMENT_KEY)
  await expect(cell).toContainText('No progress: 14 days')
  await expect(cell).toContainText('Last comment:')
  await expect(cell.locator('time').first()).toHaveAttribute('datetime', NO_PROGRESS_RECENT_UPDATE)
  await expect(cell.locator(`time[datetime="${NO_PROGRESS_EXACT_14}"]`)).toBeVisible()
  expect(NO_PROGRESS_RECENT_UPDATE).not.toBe(NO_PROGRESS_EXACT_14)
}

export const assertEmptyOldLastUpdate = async (page) => {
  const cell = updateCell(page, EMPTY_OLD_KEY)
  await expect(cell).toContainText('No comments yet · Created 14 days ago')
  await expect(cell).not.toContainText('Last comment:')
  await expect(cell.locator(`time[datetime="${NO_PROGRESS_EXACT_14}"]`)).toBeVisible()
  await expect(cell.locator('time').first()).toHaveAttribute('datetime', NO_PROGRESS_RECENT_UPDATE)
}

export const assertExcludedNoProgressKeys = async (page) => {
  for (const key of EXCLUDED_NO_PROGRESS_KEYS) {
    await expect(page.locator(`[data-issue="${key}"]`)).toHaveCount(0)
  }
}

export const assertNoProgressCopy = async (page, { columns } = {}) => {
  await expect(page.getByText(NO_PROGRESS_EXPLANATION, { exact: true })).toBeVisible()
  await expect(page.locator(`[data-issue="${OLD_COMMENT_KEY}"]`)).toBeVisible()
  await expect(page.locator(`[data-issue="${EMPTY_OLD_KEY}"]`)).toBeVisible()
  await assertOldCommentLastUpdate(page)
  await assertEmptyOldLastUpdate(page)
  await assertExcludedNoProgressKeys(page)
  if (columns === 'desktop') await assertColumns(page)
  if (columns === 'mobile') {
    const card = page.locator(`[data-issue="${OLD_COMMENT_KEY}"]`)
    for (const label of COLUMNS) {
      await expect(card.getByText(label, { exact: true })).toBeVisible()
    }
  }
  await expect(page.locator('[data-no-progress-evidence]'))
    .toContainText(formatFreshness(NO_PROGRESS_AS_OF))
}

