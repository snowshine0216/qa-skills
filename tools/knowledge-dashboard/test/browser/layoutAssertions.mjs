import { expect } from '@playwright/test'

export const assertNarrowFeedbackLayout = async page => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: 'Knowledge artifacts' }).click()
  await page.locator('.artifact-choice').first().click()
  await page.getByRole('button', { name: 'Approve selected' }).click()
  await expect(page.locator('.notice')).toContainText('nothing was published')
  await page.locator('#feedback-note').fill('Verify narrow feedback metadata wrapping independently.')
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(page.locator('.notice')).toContainText('apply-feedback remains required')
  await page.getByRole('button', { name: 'Feedback', exact: true }).click()
  const event = page.locator('.event-list article').filter({ hasText: 'Verify narrow feedback metadata wrapping independently.' })
  await expect(event).toHaveCount(1)
  const metadata = event.locator('small')
  await expect(metadata).toContainText('previous sha256:')
  const layout = await metadata.evaluate(element => ({
    clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
    cardClientWidth: element.closest('article').clientWidth, cardScrollWidth: element.closest('article').scrollWidth,
    overflowWrap: getComputedStyle(element).overflowWrap,
  }))
  expect(layout).toMatchObject({ overflowWrap: 'anywhere' })
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth)
  expect(layout.cardScrollWidth).toBeLessThanOrEqual(layout.cardClientWidth)
}
