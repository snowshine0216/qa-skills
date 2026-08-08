import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const openReviewCenter = async (page, baseUrl) => {
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
}

const captureText = target => target.innerText().then(text => text.trim())

export const captureTargetValid = ({ type, text, box, viewport, dialogOpen }) => {
  const visible = Boolean(text) && box?.width > 0 && box?.height > 0
  if (!visible) return false
  if (type === 'event-panel') return !/no matching review center records/i.test(text)
  if (type === 'success') return /durable action result/i.test(text) && !dialogOpen
  return type !== 'dialog' || Boolean(viewport)
}

const image = async (page, target, type, label, viewport) => {
  const [text, box, dialogCount] = await Promise.all([captureText(target), target.boundingBox(), page.locator('.review-action-dialog').count()])
  if (!captureTargetValid({ type, text, box, viewport, dialogOpen: dialogCount > 0 })) throw new Error(`Invalid ${label} contact-sheet capture`)
  if (type === 'success') await target.scrollIntoViewIfNeeded()
  return { label, png: (await page.screenshot({ animations: 'disabled', fullPage: type === 'dialog' })).toString('base64') }
}

const submitAction = async (page, action, comment) => {
  await page.getByRole('button', { name: action, exact: true }).first().click()
  await page.getByRole('textbox', { name: 'Required operator comment' }).fill(comment)
  await page.getByRole('button', { name: new RegExp(`Confirm ${action}`, 'i') }).click()
}

const collectStates = async (browser, baseUrl, viewport, theme, resetReviewFixture, makeDraftStale) => {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.addInitScript(selected => localStorage.setItem('qa-knowledge-dashboard-theme', selected), theme)
  await openReviewCenter(page, baseUrl)
  const states = [await image(page, page.getByRole('heading', { name: 'Review Center' }), 'page', 'Queue', viewport)]
  await page.locator('#review-center-status').selectOption('Needs review')
  await submitAction(page, 'Feedback', 'Newest feedback evidence.')
  await page.getByRole('tab', { name: 'Feedback', exact: true }).click()
  states.push(await image(page, page.locator('#review-center-panel-feedback'), 'event-panel', 'Feedback', viewport))
  await page.getByRole('button', { name: 'Dismiss message' }).click()
  await page.getByRole('tab', { name: 'Queue', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Needs review')
  await page.getByRole('button', { name: 'Approve', exact: true }).first().click()
  states.push(await image(page, page.locator('.review-action-dialog'), 'dialog', 'Validation dialog', viewport))
  await page.getByRole('textbox', { name: 'Required operator comment' }).fill('Contact sheet success evidence.')
  const approveDialog = page.locator('.review-action-dialog')
  await page.getByRole('button', { name: /Confirm approve/i }).click()
  await approveDialog.waitFor({ state: 'detached' })
  const successNotice = page.locator('.notice[role="status"]').filter({ hasText: 'durable action result' })
  await successNotice.waitFor()
  states.push(await image(page, successNotice, 'success', 'Success', viewport))
  await page.getByRole('tab', { name: 'Decision history', exact: true }).click()
  await page.locator('#review-center-status').selectOption('all')
  states.push(await image(page, page.locator('#review-center-panel-decisions'), 'event-panel', 'Decision history', viewport))
  await resetReviewFixture()
  await openReviewCenter(page, baseUrl)
  await page.locator('#review-center-status').selectOption('Draft')
  await page.getByRole('button', { name: 'Promote', exact: true }).first().click()
  await page.getByRole('textbox', { name: 'Required operator comment' }).fill('Contact sheet stale evidence.')
  await makeDraftStale()
  await page.getByRole('button', { name: /Confirm promote/i }).click()
  await page.locator('.action-result').filter({ hasText: 'Draft is stale' }).waitFor()
  states.push(await image(page, page.locator('.review-action-dialog'), 'dialog', 'Stale error', viewport))
  await page.getByRole('button', { name: 'Refresh changed artifact' }).click()
  const confirmPromotion = page.getByRole('button', { name: /Confirm promote/i })
  await confirmPromotion.waitFor()
  await page.getByRole('textbox', { name: 'Required operator comment' }).fill('Contact sheet generic error evidence.')
  await page.route('**/api/artifacts/*/promotions', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Server processing error' }) }))
  await confirmPromotion.click()
  await page.locator('.action-result').filter({ hasText: 'Server processing error' }).waitFor()
  states.push(await image(page, page.locator('.review-action-dialog'), 'dialog', 'Generic error', viewport))
  await context.close()
  return states
}

const asHtml = states => `<!doctype html><style>body{margin:12px;background:#151a21;color:#f6f7f9;font:16px system-ui}main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}figure{margin:0;border:1px solid #617086}figcaption{padding:8px;font-weight:700}img{display:block;width:100%;height:300px;object-fit:contain;object-position:top;background:#000}</style><main>${states.map(({ label, png }) => `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${png}"></figure>`).join('')}</main>`

export const writeReviewCenterContactSheets = async ({ browser, baseUrl, outputRoot, viewports, themes, resetReviewFixture, makeDraftStale }) => {
  const directory = join(outputRoot, 'contact-sheets')
  await mkdir(directory, { recursive: true })
  const captures = []
  for (const viewport of viewports) for (const theme of themes) {
    await resetReviewFixture()
    const states = await collectStates(browser, baseUrl, viewport, theme, resetReviewFixture, makeDraftStale)
    const page = await browser.newPage({ viewport })
    await page.setContent(asHtml(states))
    const path = join(directory, `review-center-${viewport.id}-${theme}.png`)
    await page.screenshot({ path, fullPage: true, animations: 'disabled' })
    await page.close()
    captures.push(path)
  }
  return captures
}
