import { expect } from '@playwright/test'
import { openView, assertNoClip, finishJourney } from './journeys.mjs'

export async function enhancementJourney({ page, harness, device }) {
  harness.use('bi')
  await page.setViewportSize(device === 'desktop' ? { width: 1440, height: 1000 } : { width: 390, height: 844 })
  await openView(page, harness.url)
  const story = page.locator('[data-issue="BI-10"]')
  await expect(story.locator('[data-issue-type]')).toHaveText('Story · Customer enhancement')
  await expect(story.locator('[data-scope-verdict]')).toContainText('in-scope')
  await expect(story.getByRole('button', { name: /Assign/ })).toBeDisabled()
  await expect(story.getByText(/No roster candidate is authorized/)).toBeVisible()
  await expect(story.locator('a').first()).toHaveAttribute('href', /browse\/BI-10$/)
  await page.locator('form.filters select[name="project"]').selectOption('BI')
  await expect(story).toBeVisible()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(story.locator('[data-issue-type]')).toHaveText('Story · Customer enhancement')
  await assertNoClip(page)
  await finishJourney(page, `bi-enhancement-${device}`)
}
