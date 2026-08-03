import { chromium, test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { startServer } from '../server.mjs'

const DEFAULT_MAIN_ROOT = '/Users/xuyin/Documents/Repository/qa-skills'
const MAIN_ROOT = process.env.BCIN_8194_MAIN_ROOT || DEFAULT_MAIN_ROOT
const SKILL = 'qa-browser-test'
const FEATURE = 'BCIN-8194'
const RUN_ID = '20260802T122459Z-361688b5'
const IMAGE_PATH = `${MAIN_ROOT}/output/${SKILL}/${FEATURE}/runs/${RUN_ID}`
  + '/scenarios/campaign_fcaab110:master/screenshots/002-subscription-entry-hidden.png'
const REQUIRE_RETAINED_ARTIFACT = process.env.BCIN_8194_REQUIRE_PNG === '1'
const ARTIFACT_AVAILABLE = existsSync(IMAGE_PATH)

let server
let baseUrl

test.use({ launchOptions: { executablePath: chromium.executablePath() } })

test.beforeAll(async () => {
  server = startServer({ mainRoot: MAIN_ROOT, port: 0, floor: null })
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

test.afterAll(async () => {
  if (!server) return
  await new Promise((resolve) => server.close(resolve))
})

test.skip(!ARTIFACT_AVAILABLE && !REQUIRE_RETAINED_ARTIFACT,
  `retained BCIN-8194 PNG is unavailable at ${IMAGE_PATH}; set BCIN_8194_MAIN_ROOT to a retained run root`)

test('the prior BCIN-8194 PNG is served byte-for-byte and decoded by Chromium', async ({ page, request }, testInfo) => {
  expect(ARTIFACT_AVAILABLE,
    `BCIN-8194 browser gate requires the retained PNG at ${IMAGE_PATH}`).toBe(true)
  const bytes = readFileSync(IMAGE_PATH)
  const diskDigest = createHash('sha256').update(bytes).digest('hex')
  const query = new URLSearchParams({
    skill: SKILL, feature: FEATURE, run: RUN_ID, path: IMAGE_PATH,
  })
  const artifactUrl = `${baseUrl}/api/artifact?${query.toString()}`
  const response = await request.get(artifactUrl)

  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toMatch(/^image\/png(?:;|$)/)
  expect(response.headers()['x-artifact-sha256']).toBe(diskDigest)
  expect(createHash('sha256').update(await response.body()).digest('hex')).toBe(diskDigest)

  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: 'All features', exact: true })).toBeVisible()
  await page.evaluate(async ({ path, url, sha256, size }) => {
    await window.openArtifact({
      name: '002-subscription-entry-hidden.png', path, sha256, bytes: size,
    }, url)
  }, { path: IMAGE_PATH, url: artifactUrl, sha256: diskDigest, size: bytes.length })

  const image = page.locator('#L3 img[alt="002-subscription-entry-hidden.png"]')
  await expect(image).toBeVisible()
  const decoded = await image.evaluate(async (element) => {
    if (!element.complete) {
      await new Promise((resolve) => {
        element.addEventListener('load', resolve, { once: true })
        element.addEventListener('error', resolve, { once: true })
      })
    }
    return {
      complete: element.complete,
      naturalWidth: element.naturalWidth,
      naturalHeight: element.naturalHeight,
    }
  })
  expect(decoded).toMatchObject({ complete: true, naturalWidth: 1400, naturalHeight: 900 })
  expect(decoded.naturalWidth).toBeGreaterThan(0)
  expect(decoded.naturalHeight).toBeGreaterThan(0)
  await page.screenshot({ path: testInfo.outputPath('png-viewer.png'), fullPage: true })
})
