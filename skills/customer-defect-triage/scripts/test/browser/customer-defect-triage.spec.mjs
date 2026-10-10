import { registerOthersJourneys } from './others-journey.mjs'
import { enhancementJourney } from './bi-enhancement-journey.mjs'
import { test, expect } from '@playwright/test'
import { PCHEN, XUYIN, YAOLLI } from './fixtures.mjs'
import { startFixtureServer } from './fixture-server.mjs'
import {
  assertColumns, assertKeyboardFocus, assertNewTabLink, assertNoClip, assertSummaries,
  assertVisibleText, fillAssignDialog, finishJourney, openView, prepareCaptureDir, recordOperator,
  writeAccessibility,
} from './journeys.mjs'
import {
  EMPTY_OLD_KEY, NO_PROGRESS_EXPLANATION, OLD_COMMENT_KEY,
} from './no-progress-fixtures.mjs'
import {
  assertNoProgressCopy, captureNoProgressEvidence, clickNoProgressMetric,
} from './no-progress-journey.mjs'

let harness

test.beforeAll(async () => {
  await prepareCaptureDir()
  harness = await startFixtureServer()
})

test.afterAll(async () => {
  await writeAccessibility()
  await harness?.close()
})

test.beforeEach(async ({ page }) => {
  harness.reset()
  await page.addInitScript(() => localStorage.removeItem('customer-defect-triage.recorded-operator.v1'))
})

const row = (page, key) => page.locator(`[data-issue="${key}"]`)

test('triage-desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openView(page, harness.url)
  await expect(page.getByRole('heading', { name: 'Customer Defect Triage' })).toBeVisible()
  await expect(page.getByText('Live triage', { exact: true })).toBeVisible()
  await expect(page.locator('form.filters select[name="qe"]')).toBeVisible()
  await expect(page.locator('[data-layout="desktop"]')).toBeVisible()
  await assertSummaries(page)
  await assertColumns(page)
  await assertVisibleText(row(page, 'BCFR-9'), 'BCFR-9')
  await assertVisibleText(row(page, 'BCFR-9'), 'Escalated')
  await expect(row(page, 'BCFR-9').getByText(/ordinary assignment is unavailable/i)).toHaveCount(0)
  const exception = row(page, 'BCFR-11')
  await expect(exception.getByText(/policy exception/i)).toBeVisible()
  await expect(exception.getByRole('button', { name: /Assign/ })).toBeDisabled()
  await expect(exception.locator('[data-assignment-policy="qe_poc_not_applicable_policy_exception"]')).toBeVisible()
  await assertNewTabLink(page, 'BCDA-1')
  await assertKeyboardFocus(page)
  await assertNoClip(page)
  await finishJourney(page, 'triage-desktop')
})

test('triage-medium', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 1000 })
  await openView(page, harness.url)
  await expect(page.locator('[data-layout="medium"]')).toBeVisible()
  await expect(row(page, 'BCDA-1').locator('.issue-key')).toHaveText('BCDA-1')
  await expect(row(page, 'BCDA-1').getByText('Open', { exact: true })).toBeVisible()
  await expect(row(page, 'BCDA-1').locator('[data-field="assignee"]')).toBeVisible()
  await expect(row(page, 'BCDA-1').locator('[data-field="comment"]')).toBeVisible()
  await expect(row(page, 'BCDA-1').locator('[data-field="proposal"]')).toBeVisible()
  await expect(row(page, 'BCDA-1').locator('[data-field="action"]')).toBeVisible()
  await assertNoClip(page)
  await finishJourney(page, 'triage-medium')
})

test('triage-mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openView(page, harness.url)
  await expect(page.locator('[data-layout="narrow"]')).toBeVisible()
  const card = row(page, 'BCDA-1')
  for (const label of ['Issue / company', 'Key / project', 'Priority / status', 'Current assignee', 'Latest comment', 'Last update', 'AI proposal', 'Action']) {
    await expect(card.getByText(label, { exact: true })).toBeVisible()
  }
  await expect(card.locator('.issue-key')).toHaveText('BCDA-1')
  await expect(card.getByText('No comments yet')).toBeVisible()
  await assertNoClip(page)
  await finishJourney(page, 'triage-mobile')
})

test('summary', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openView(page, harness.url, '/?view=summary')
  await expect(page.getByRole('heading', { name: 'Customer Defect Triage' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'End-of-day summary' })).toBeVisible()
  await expect(page.getByText(/Q[1-4]/).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'QE processing' }).nth(1)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'AI proposal' }).first()).toBeVisible()
  await expect(page.getByText('Carried forward since prior summary')).toBeVisible()
  await expect(page.getByText('Tickets assigned')).toBeVisible()
  await expect(page.getByText('null', { exact: true })).toHaveCount(0)
  await expect(page.getByText(/Pending|—/).first()).toBeVisible()
  await finishJourney(page, 'summary')
  await openView(page, harness.url, '/?view=journal&issue=BCDA-1')
  await expect(page.locator('input[name="issue"]')).toHaveValue('BCDA-1')
  await expect(page.locator('[data-event="evt-bcda-1"]')).toBeVisible()
  await expect(page.locator('[data-event="evt-1"]')).toHaveCount(0)
})

test('needs-human-review', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await recordOperator(page)
  await openView(page, harness.url)
  const issue = row(page, 'BCDA-1')
  await expect(issue.getByText('Unscheduled · Needs human review')).toBeVisible()
  await expect(issue.getByRole('button', { name: 'Assign & comment' })).toBeEnabled()
  await finishJourney(page, 'needs-human-review')
  await issue.getByRole('button', { name: 'Assign & comment' }).click()
  const dialog = await fillAssignDialog(page, { target: PCHEN, reason: 'capacity' })
  await expect(dialog.getByLabel('Acting as')).toHaveValue(XUYIN)
  harness.holdAssign()
  const [request] = await Promise.all([
    page.waitForRequest((item) => item.url().includes('/assign') && item.method() === 'POST'),
    dialog.getByRole('button', { name: 'Assign & comment' }).click(),
  ])
  await expect(page.locator('#assign-dialog')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Commenting' })).toBeDisabled()
  await expect(dialog.getByLabel('Note')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('#assign-dialog')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Commenting' })).toBeDisabled()
  harness.releaseAssign()
  expect(request.postDataJSON()).toMatchObject({
    actionKind: 'assign',
    selectedAccountId: PCHEN,
    recordedOperatorAccountId: XUYIN,
    assignmentReason: 'capacity',
  })
  expect(request.postDataJSON().priorCommandId).toBeUndefined()
  await expect(page.locator('[data-live-region]')).toHaveText(`Assigned BCDA-1`)
  await expect(issue.locator('[data-field="assignee"]')).toHaveAttribute('data-account', PCHEN)
  await expect(page.locator('#assign-dialog')).toBeHidden()
})

test('assignment-pending', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  harness.use('pending')
  await recordOperator(page)
  await openView(page, harness.url)
  const issue = row(page, 'BCDA-22')
  await expect(issue.getByText('Assigning in Jira…')).toBeVisible()
  await expect(issue.locator('[data-field="selected-account"]')).toHaveAttribute('data-account', PCHEN)
  await expect(issue.locator('[data-field="assignee"]')).toHaveAttribute('data-account', YAOLLI)
  await expect(issue.getByRole('button', { name: /Assign/ })).toBeDisabled()
  await finishJourney(page, 'assignment-pending')
})

test('stale-revision', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  harness.use('stale')
  await recordOperator(page)
  await openView(page, harness.url)
  const issue = row(page, 'BCED-4')
  await issue.getByRole('button', { name: 'Assign & comment' }).click()
  const dialog = await fillAssignDialog(page, { target: XUYIN, reason: 'domain_mismatch' })
  await dialog.getByRole('button', { name: 'Assign & comment' }).click()
  await expect(issue.getByText(/stale revision/i)).toBeVisible()
  await expect(issue.getByRole('button', { name: 'Refresh' })).toBeVisible()
  await expect(page.locator('[data-live-region]')).toContainText(/stale/i)
  await expect(page.locator('[data-live-region]')).not.toContainText(/Assigned|Submitted/i)
  await finishJourney(page, 'stale-revision')
})

test('assignment-confirmed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await recordOperator(page)
  await openView(page, harness.url)
  const issue = row(page, 'BCDA-40')
  await expect(issue.getByText('Human assigned', { exact: true })).toBeVisible()
  await expect(issue.getByText(/Recorded operator: xuyin/)).toBeVisible()
  await expect(issue.locator('[data-field="assignee"]')).toHaveAttribute('data-account', XUYIN)
  await expect(issue.getByText('AI proposed · Human assigned')).toBeVisible()
  await expect(issue.getByRole('button', { name: 'Reassign & comment' })).toBeEnabled()
  await finishJourney(page, 'assignment-confirmed')
  await issue.getByRole('button', { name: 'Reassign & comment' }).click()
  const dialog = await fillAssignDialog(page, { target: PCHEN, reason: 'domain_mismatch' })
  const [request] = await Promise.all([
    page.waitForRequest((item) => item.url().includes('/assign') && item.method() === 'POST'),
    dialog.getByRole('button', { name: 'Assign & comment' }).click(),
  ])
  expect(request.postDataJSON()).toMatchObject({
    actionKind: 'reassign',
    priorCommandId: 'cmd-40',
    originProposalDecisionRef: 'prop-40',
    expectedSourceRevision: 'rev-40',
    selectedAccountId: PCHEN,
  })
})

test('corrected-proposal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openView(page, harness.url)
  const issue = row(page, 'BCDA-41')
  await expect(issue.getByText('Human assigned a different QE')).toBeVisible()
  await expect(issue.getByText('xuyin · 93%')).toBeVisible()
  await expect(issue.locator('[data-field="assignee"]')).toHaveAttribute('data-account', PCHEN)
  await finishJourney(page, 'corrected-proposal')
})

test('no-proposal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openView(page, harness.url)
  const issue = row(page, 'BCDA-42')
  await expect(issue.getByText('Human selected · No AI proposal')).toBeVisible()
  await expect(issue.getByText(/No proposal · 62% < 80% gate/)).toBeVisible()
  await finishJourney(page, 'no-proposal')
})

test('processed-non-triage', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openView(page, harness.url, '/?processing=processed')
  const issue = row(page, 'BCDA-10700')
  await expect(issue).toBeVisible()
  await expect(issue.getByText('Not active triage', { exact: true })).toBeVisible()
  await expect(issue.getByText(PCHEN, { exact: true })).toBeVisible()
  await expect(issue.getByText(XUYIN, { exact: true })).toBeVisible()
  await expect(issue.getByText('roster_comment')).toHaveCount(2)
  await expect(page.locator('[data-processing="processed"]')).toContainText(/1/)
  await expect(issue.getByRole('button', { name: /Assign/ })).toBeDisabled()
  await expect(issue.locator('[data-assignment-policy="not_active_triage"]')).toBeVisible()
  await expect(issue.getByText(/ordinary assignment is unavailable/i)).toBeVisible()
  await finishJourney(page, 'processed-non-triage')
})

test('no-progress tab explains last-comment age and preserves the live view', async ({ page }) => {
  test.setTimeout(120_000)
  harness.use('no-progress-comments')
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await expect(page.getByText(NO_PROGRESS_EXPLANATION, { exact: true })).toHaveCount(0)
  await clickNoProgressMetric(page)
  await expect(page).toHaveURL(/view=no-progress/)
  await assertNoProgressCopy(page, { columns: 'desktop' })
  await assertNoClip(page)
  await captureNoProgressEvidence(page, 'desktop.png')

  await page.locator('form.filters select[name="project"]').selectOption('BCIN')
  await expect(page).toHaveURL(/project=BCIN/)
  await expect(row(page, OLD_COMMENT_KEY)).toBeVisible()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('form.filters select[name="project"]')).toHaveValue('BCIN')
  await expect(row(page, OLD_COMMENT_KEY)).toBeVisible()
  await page.locator('nav.views a[data-view-link="live"]').click()
  await expect(row(page, 'BCDA-1')).toBeVisible()
  await expect(row(page, EMPTY_OLD_KEY)).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  harness.use('no-progress-comments')
  await openView(page, harness.url, '/?view=no-progress')
  await assertNoProgressCopy(page, { columns: 'mobile' })
  await assertNoClip(page)
  await captureNoProgressEvidence(page, 'mobile.png')

  harness.use('incomplete')
  await openView(page, harness.url, '/?view=no-progress')
  await expect(page.locator('[data-no-progress-evidence]')).toBeVisible()
  await expect(page.locator('[data-no-progress-evidence]')).toContainText(/incomplete/i)
  await expect(page.locator('[data-no-progress-evidence]')).not.toContainText('4')
  await captureNoProgressEvidence(page, 'incomplete.png')
  await page.locator('nav.views a[data-view-link="live"]').click()
  await expect(row(page, 'BCDA-1')).toBeVisible()
  await page.locator('nav.views a[data-view-link="summary"]').click()
  await expect(page.getByRole('heading', { name: 'End-of-day summary' })).toBeVisible()

  harness.use('no-progress-commented')
  await openView(page, harness.url, '/?view=no-progress')
  await expect(page.locator('[data-summary="No progress ≥14 days"] .count')).toHaveText('2')
  await expect(row(page, EMPTY_OLD_KEY)).toHaveCount(0)
  await expect(row(page, OLD_COMMENT_KEY)).toBeVisible()
})


for (const [device, viewport] of [
  ['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }],
]) {
  test(`bi-normal-${device}`, async ({ page }) => {
    harness.use('bi')
    await page.setViewportSize(viewport)
    await openView(page, harness.url)
    const bi = row(page, 'BI-1')
    await expect(bi).toBeVisible()
    await expect(bi.getByText('Defect', { exact: true })).toBeVisible()
    await expect(bi.locator('[data-scope-verdict]')).toHaveText(/in-scope/)
    await expect(bi.getByRole('button', { name: /Assign/ })).toBeDisabled()
    await expect(bi.getByText(/No roster candidate is authorized/)).toBeVisible()
    await expect(bi.locator('a').first()).toHaveAttribute('href', /browse\/BI-1$/)
    await expect(page.locator('.triage-board [data-issue="BI-2"]')).toHaveCount(0)
    await expect(page.locator('.triage-board [data-issue="BI-3"]')).toHaveCount(0)
    await expect(page.locator('form.filters select[name="project"] option[value="BI"]')).toHaveCount(1)
    await assertNoClip(page)
    await finishJourney(page, `bi-normal-${device}`)
  })
}

registerOthersJourneys(test, () => harness)

for (const device of ['desktop', 'mobile']) {
  test(`bi-enhancement-${device}`, async ({ page }) => {
    await enhancementJourney({ page, harness, device })
  })
}
