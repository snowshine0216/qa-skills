import { test, expect } from '@playwright/test'
import { readPreviousHourProjection } from '../../lib/deploy/hourProjection.mjs'
import { createTriageServer } from '../../lib/http/server.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { customerJourney, managed, outside, unclear, closed } from '../biIntake/journey-fixtures.mjs'
import { fields } from '../biIntake/fixtures.mjs'
import { join } from 'node:path'
import { assertNoClip, finishJourney, prepareCaptureDir, writeAccessibility } from './journeys.mjs'

const others = (page) => page.getByRole('region', { name: 'Others' })
const issue = (page) => page.locator('[data-issue="BI-1"]')
const normal = (page) => page.locator('.triage-board [data-issue="BI-1"]')

async function serve(journey) {
  const server = createTriageServer({
    readProjection: () => readPreviousHourProjection(join(journey.h.outputDir, 'runtime/hours')),
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)) }
}

async function verifyGrouping(page, journey, name) {
  await expect(others(page).getByText('Needs scope review', { exact: true })).toBeVisible()
  await expect(issue(page).getByText('Named owning team needs a confirmed managed project mapping')).toBeVisible()
  await journey.refresh({ components: [], customfield_team: { value: 'INTEGRATIONS' } })
  await page.reload()
  await expect(others(page).getByText('Needs scope review', { exact: true })).toBeVisible()
  await expect(others(page).getByRole('button')).toHaveCount(0)
  await finishJourney(page, `${name}-unknown-team`)
  await journey.refresh(managed, { deliveryFailure: true })
  await page.reload()
  await expect(normal(page)).toBeVisible()
  await expect(normal(page).getByRole('button', { name: /Assign/ })).toBeDisabled()
  await expect(normal(page).getByText(/No roster candidate is authorized/)).toBeVisible()
  await expect(page.locator('[data-summary="All tickets"] .count')).toHaveText('2')
  await finishJourney(page, `${name}-managed`)
  await journey.refresh()
  await journey.refresh({ [fields.release.fieldId]: { name: 'Scheduled' } })
  await page.reload()
  await expect(normal(page)).toHaveCount(0)
  await expect(others(page).locator('[data-issue]')).toHaveCount(0)
  await journey.refresh(outside)
  await page.reload()
  await expect(others(page).getByText('Out of scope', { exact: true })).toBeVisible()
  await expect(others(page).getByRole('button')).toHaveCount(0)
  await expect(page.locator('[data-summary="All tickets"] .count')).toHaveText('1')
  await finishJourney(page, `${name}-outside`)
}

async function verifyFailureAndClosure(page, journey, name) {
  const result = await refreshHour({ ...journey.h.options, runId: 'run-2026-10-10T09',
    now: '2026-10-10T09:00:00.000Z', jiraReads: { ...journey.h.options.jiraReads,
      getIssue: async () => { throw new Error('fixture partial hydration') },
    } })
  expect(result.projection.health.status).toBe('degraded')
  await page.reload()
  await expect(issue(page)).toBeVisible()
  const health = await page.request.get(new URL('/health', page.url()).href)
  expect(await health.json()).toMatchObject({ status: 'degraded', freshness: result.projection.health.freshness })
  await expect(page.locator('.freshness')).toContainText('Jira freshness')
  await finishJourney(page, `${name}-health`)
  await journey.refresh(unclear)
  await page.reload()
  await expect(others(page).getByText('Needs scope review', { exact: true })).toBeVisible()
  await journey.refresh(closed)
  await page.reload()
  await expect(issue(page)).toHaveCount(0)
  await expect(others(page).getByText(/No out-of-scope or unclear/)).toBeVisible()
  await expect(page.locator('[data-summary="All tickets"] .count')).toHaveText('1')
  await finishJourney(page, `${name}-closed`)
}

test.beforeAll(prepareCaptureDir)
test.afterAll(writeAccessibility)
for (const type of ['Defect', 'Story']) {
  for (const [device, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
    test(`bi-R1-${type}-${device}`, async ({ page }) => {
      test.setTimeout(120_000)
      const name = `bi-R1-${type}-${device}`
      const journey = await customerJourney(type)
      await journey.refresh({ customfield_team: { value: 'LIBRARY' } })
      const app = await serve(journey)
      try {
        await page.setViewportSize(viewport)
        await page.goto(app.url)
        await expect(issue(page).getByText(type, { exact: true })).toBeVisible()
        await expect(issue(page).getByRole('link', { name: /BI-1.*new tab/ })).toHaveAttribute('href', /browse\/BI-1$/)
        await verifyGrouping(page, journey, name)
        await verifyFailureAndClosure(page, journey, name)
        await assertNoClip(page)
      } finally { await app.close() }
    })
  }
}
