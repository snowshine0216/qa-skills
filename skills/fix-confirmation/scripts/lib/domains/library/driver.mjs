import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { retainCapture } from './captures.mjs'

export async function openControlledBrowser(library) {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: true })
  try {
    const context = await browser.newContext({ viewport: library.viewport, serviceWorkers: 'block' })
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(library.url).origin ? route.continue() : route.abort())
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    await page.goto(library.url)
    return { page, close: () => browser.close() }
  } catch (error) { await browser.close(); throw error }
}

export async function observeFixtureTarget(page, library, target) {
  const actual = await page.locator('meta[name="fc-fixture"]').getAttribute('content')
  const binding = JSON.parse(actual)
  const matches = binding.fixture === true && binding.surface === 'Library' && binding.dataSet === library.authority.dataSet &&
    digestValue(binding.target) === digestValue(target) && page.url() === library.url
  return { binding, matches }
}

async function performCheck(page, check, library) {
  if (check.action === 'submit-prompt') {
    await page.locator('#prompt').fill(library.data.prompt)
    await page.locator('#submit').click()
    return { observed: await page.locator('#prompt-result').textContent() }
  }
  if (check.action === 'filter-results') {
    if (await page.locator('#apply-filter').isDisabled()) return { observed: await page.locator('#prerequisite').textContent(),
      blocker: { known: true, reason: 'Synthetic filter data unavailable', source: 'Real fixture prerequisite control' } }
    await page.locator('#filter').fill(library.data.filter)
    await page.locator('#apply-filter').click()
    return { observed: await page.locator('#rows').textContent() }
  }
  if (check.action !== 'reset-results') throw new Error('UNSAFE_ACTION')
  await page.locator('#reset').click()
  return { observed: await page.locator('#rows').textContent() }
}

export function createControlledExecutor(library, { root, openBrowser = openControlledBrowser } = {}) {
  let session = null, dependencyMissing = false
  const close = async () => { if (session) { await session.close(); session = null } }
  const observe = async (check, context) => {
    session ??= await openBrowser(structuredClone(library))
    const { binding, matches } = await observeFixtureTarget(session.page, library, context.target)
    const result = matches ? await performCheck(session.page, check, library) : { observed: 'Actual fixture target/configuration mismatch',
      blocker: { known: true, reason: 'Actual browser target binding does not match authorization', source: 'Real page metadata and origin' } }
    const observation = { ...result, target: binding.target, status: result.blocker ? 'blocked' : result.observed === check.oracle ? 'pass' : 'fail',
      limitations: ['Synthetic controlled fixture only; no actual customer fix confirmation'],
      eventTime: { state: 'known', value: new Date().toISOString(), source: 'Real browser observation' } }
    const evidence = await retainCapture(session.page, observation, { root, ...context, checkId: check.id, viewport: library.viewport })
    return { ...observation, evidence: [evidence] }
  }
  const execute = async (check, context) => {
    try { return await observe(check, context) }
    catch (error) {
      if (error.code === 'ERR_MODULE_NOT_FOUND' || error.message.includes('Executable doesn\'t exist')) {
        dependencyMissing = true
        return { status: 'blocked', target: context.target, observed: 'Browser dependency unavailable',
          blocker: { known: true, reason: 'Required controlled browser dependency unavailable', source: 'Browser launch/import failure' },
          limitations: ['No browser actions or live fallback executed'] }
      }
      if (session?.page.isClosed()) throw Object.assign(new Error('Owned browser interrupted'), { name: 'AbortError' })
      throw error
    }
  }
  return { execute, close, dependencyMissing: () => dependencyMissing }
}
