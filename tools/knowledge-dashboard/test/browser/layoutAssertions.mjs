import { expect } from '@playwright/test'

export const assertNarrowFeedbackLayout = async page => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: 'Feedback' }).click()
  const metadata = page.locator('.event-list article small').filter({ hasText: 'previous sha256:' })
  await expect(metadata).toHaveCount(1)
  const layout = await metadata.evaluate(element => ({
    clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
    cardClientWidth: element.closest('article').clientWidth, cardScrollWidth: element.closest('article').scrollWidth,
    overflowWrap: getComputedStyle(element).overflowWrap,
  }))
  expect(layout).toMatchObject({ overflowWrap: 'anywhere' })
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth)
  expect(layout.cardScrollWidth).toBeLessThanOrEqual(layout.cardClientWidth)
}
