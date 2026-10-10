import { expect } from '@playwright/test'
import { assertNewTabLink, assertNoClip, finishJourney, openView } from './journeys.mjs'
const row = (page, key) => page.locator(`[data-issue="${key}"]`)

const verifyJiraNavigation = async (page, section) => {
  await page.context().route('**/browse/BI-2', (route) => route.fulfill({ body: 'Fixture Jira ticket', contentType: 'text/plain' }))
  const popup = page.waitForEvent('popup')
  await section.getByRole('link', { name: 'BI-2 (opens in a new tab)' }).click()
  const jira = await popup
  await jira.waitForLoadState('domcontentloaded')
  await expect(jira).toHaveURL('https://strategyagile.atlassian.net/browse/BI-2')
  await jira.close()
}

export const registerOthersJourneys = (test, getHarness) => {
  for (const [device, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
    test(`others-${device}`, async ({ page }) => {
      const harness = getHarness()
      harness.use('bi')
      await page.setViewportSize(viewport)
      await openView(page, harness.url)
      const section = page.getByRole('region', { name: 'Others' })
      await expect(section).toBeVisible()
      await expect(section.getByRole('heading', { name: 'Others', exact: true })).toBeVisible()
      await expect(section.getByText('Out of scope', { exact: true })).toBeVisible()
      await expect(section.getByText('Needs scope review', { exact: true })).toBeVisible()
      await expect(section.getByText('Explicit owning project is outside the managed project set')).toBeVisible()
      await expect(section.getByText('Missing confirmed managed product/team ownership evidence')).toBeVisible()
      await expect(section.getByRole('button')).toHaveCount(0)
      await expect(section.getByText('Defect', { exact: true })).toHaveCount(2)
      await expect(row(page, 'BI-1')).toBeVisible()
      await expect(page.locator('[data-summary="All tickets"] .count')).toHaveText('2')
      await assertNewTabLink(page, 'BI-2')
      await verifyJiraNavigation(page, section)
      await page.getByLabel('Project', { exact: true }).selectOption('BCFR')
      await expect(section.getByText('No out-of-scope or unclear customer issues match the current filters.')).toBeVisible()
      await page.getByLabel('Project', { exact: true }).selectOption('BI')
      await expect(section.locator('[data-issue]')).toHaveCount(2)
      await page.getByRole('searchbox', { name: 'Search', exact: true }).fill('BI-3')
      await expect(section.locator('[data-issue]')).toHaveCount(1)
      await page.getByRole('searchbox', { name: 'Search', exact: true }).fill('')
      await expect(section.locator('[data-issue]')).toHaveCount(2)
      await assertNoClip(page)
      await finishJourney(page, `others-${device}`)
      harness.use('others-empty')
      await page.reload()
      await expect(section.locator('[data-issue]')).toHaveCount(0)
      await finishJourney(page, `others-empty-${device}`)
      harness.use('bi')
      await page.reload()
      await expect(section.locator('[data-issue]')).toHaveCount(2)
      harness.use('others-managed')
      await page.reload()
      await expect(section.locator('[data-issue]')).toHaveCount(1)
      await expect(page.locator('.triage-board [data-issue="BI-3"]')).toBeVisible()
      await expect(page.locator('[data-summary="All tickets"] .count')).toHaveText('3')
      await finishJourney(page, `others-refresh-${device}`)
    })
  }
}
