import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'

let harness
let outputRoot
const NODE_LABELS = ['Customer issue', 'Introducing change', 'Affected artifact', 'Applicable tests', 'Investigation', 'Learning action']

const requestedTarget = () => {
  const value = process.env.CDT_RECOVERY_TARGET_URL
  if (!value) throw new Error('CDT_RECOVERY_TARGET_URL must name an explicit isolated localhost port')
  const target = new URL(value)
  const local = ['127.0.0.1', 'localhost'].includes(target.hostname)
  if (!local || !target.port || target.pathname !== '/' || target.search || target.hash) {
    throw new Error(`invalid isolated capture URL: ${value}`)
  }
  return target
}

test.beforeAll(async () => {
  const target = requestedTarget()
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-stage0-'))
  harness = await startPersistedServer({ outputRoot, host: target.hostname, port: Number(target.port) })
  expect(new URL(harness.url).href).toBe(target.href)
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('S0-PERSISTED-SOURCE', async ({ page }, testInfo) => {
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  const identity = await page.evaluate(async release => {
    const response = await fetch(`/api/manager?release=${release}`)
    return response.json()
  }, harness.manifest.release.id)
  expect(identity).toMatchObject({
    snapshotId: harness.identity.snapshotId,
    reviewRevision: harness.identity.reviewRevision,
    bundleVersion: harness.identity.bundleVersion,
    availability: harness.manifest.assertions.availability,
  })
  await expect(page.locator('[data-stat="population"]')).toContainText(String(harness.manifest.assertions.population))
  const viewport = page.viewportSize()
  expect(viewport).toEqual(testInfo.project.name === 'recovery-desktop'
    ? { width: 1440, height: 1000 }
    : { width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('persisted-source.png'), fullPage: true })
})

test('S0-REFERENCE-PARITY', async ({ page }, testInfo) => {
  await page.goto(`${harness.referenceUrl}?case=BCIN-6936`)
  await expect(page.getByRole('heading', { name: 'Customer Defect Trends' })).toBeVisible()
  await expect(page.locator('.chain-step')).toHaveCount(harness.manifest.assertions.referenceEvidenceNodes)
  const labels = (await page.locator('.chain-step > div > p').allTextContents()).map(label => label.trim())
  expect(labels).toEqual(NODE_LABELS)
  for (const id of harness.manifest.assertions.referenceCases) {
    await expect(page.locator(`[data-case="${id}"]`)).toBeVisible()
  }
  expect(page.viewportSize()).toEqual(testInfo.project.name === 'recovery-desktop'
    ? { width: 1440, height: 1000 }
    : { width: 390, height: 844 })
  const proofPath = testInfo.outputPath('six-node-order.json')
  const htmlPath = testInfo.outputPath('reviewed-reference.html')
  await writeFile(proofPath, `${JSON.stringify({ claimId: 'six-node-order', nodeLabels: labels }, null, 2)}\n`)
  await writeFile(htmlPath, await page.content())
  await testInfo.attach('six-node-order', { path: proofPath, contentType: 'application/json' })
  await testInfo.attach('reviewed-html', { path: htmlPath, contentType: 'text/html' })
  await page.screenshot({ path: testInfo.outputPath('reference-parity.png'), fullPage: true })
})
