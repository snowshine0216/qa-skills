import { afterEach, describe, expect, test } from 'vitest'
import { SAFETY_FLAGS, scanPatch } from '../../lib/scan/diffScan.mjs'
import { scanWorktree } from '../../lib/scan/scanCommand.mjs'
import { BASE_FILES, CLEAN_CANDIDATES, FLAGGED_CANDIDATES, LOOSENED_CHAIN_CANDIDATES, RAISED_WAIT_TIMEOUT_CHANGES }
  from './fixtures/candidates.mjs'
import { candidateRepository } from './fixtures/repository.mjs'

// T11-02 (ADR-0039 §5): conservative pattern rules over the candidate patch.
const repositories = []
afterEach(() => repositories.splice(0).forEach(repository => repository.cleanup()))
async function scanCandidate(changes) {
  const repository = candidateRepository({ baseFiles: BASE_FILES, changes })
  repositories.push(repository)
  return scanWorktree({ worktreePath: repository.root, baseRef: repository.base })
}

describe('T11-02 one fixture candidate per flag', () => {
  test('the fixtures cover all seven ADR-0039 flags', () => {
    expect(FLAGGED_CANDIDATES.map(candidate => candidate.flag)).toEqual(SAFETY_FLAGS)
  })

  test.each(FLAGGED_CANDIDATES)('$flag is detected, and only that flag', async ({ flag, changes }) => {
    const result = await scanCandidate(changes)
    expect(result).toMatchObject({ ok: true, safetyScan: { flags: [flag] } })
  })
})

describe('T11-02 clean refactors', () => {
  test.each(CLEAN_CANDIDATES)('a $name does not flag', async ({ changes }) => {
    const result = await scanCandidate(changes)
    expect(result).toMatchObject({ ok: true, safetyScan: { flags: 'none' }, findings: [] })
  })
})

const patchOf = (path, lines, header = '') => [`diff --git a/${path} b/${path}`, header, `--- a/${path}`, `+++ b/${path}`,
  '@@ -1,1 +1,1 @@', ...lines].filter(Boolean).join('\n')

describe('T11-02 patch rules', () => {
  test('a commented-out assertion counts as removed', () => {
    const patch = patchOf('tests/wdio/specs/a.spec.js', ['-    await expect(page.title).toHaveText(\'A\')',
      '+    // await expect(page.title).toHaveText(\'A\')'])
    expect(scanPatch(patch).flags).toEqual(['assertion_removed'])
  })

  test('a swallowed failure loosens the assertion', () => {
    const patch = patchOf('tests/wdio/specs/a.spec.js', ['-    await page.save()', '+    await page.save().catch(() => {})'])
    expect(scanPatch(patch).flags).toEqual(['assertion_loosened'])
  })

  test('a larger timeout written as a product of numbers is still an increase', () => {
    const patch = patchOf('tests/wdio/specs/a.spec.js', ['-    await el.waitForDisplayed({ timeout: 5000 })',
      '+    await el.waitForDisplayed({ timeout: 20 * 1000 })'])
    expect(scanPatch(patch).flags).toEqual(['timeout_increased'])
  })

  test('a longer pause is a wait added', () => {
    const patch = patchOf('tests/wdio/specs/a.spec.js', ['-    await browser.pause(500)', '+    await browser.pause(5000)'])
    expect(scanPatch(patch).flags).toEqual(['wait_or_sleep_added'])
  })

  test('.only and xit both skip tests', () => {
    expect(scanPatch(patchOf('tests/wdio/specs/a.spec.js', ["-  it('[TC1] a', run)", "+  it.only('[TC1] a', run)"])).flags)
      .toEqual(['test_skipped'])
    expect(scanPatch(patchOf('tests/wdio/specs/a.spec.js', ["-  it('[TC1] a', run)", "+  xit('[TC1] a', run)"])).flags)
      .toEqual(['test_skipped'])
  })

  test('a binary product file and a rename out of tests touch product code', () => {
    const binary = ['diff --git a/production/web/logo.png b/production/web/logo.png', 'index 1111111..2222222 100644',
      'Binary files a/production/web/logo.png and b/production/web/logo.png differ'].join('\n')
    const moved = ['diff --git a/tests/wdio/utils/share.js b/production/src/share.js', 'similarity index 100%',
      'rename from tests/wdio/utils/share.js', 'rename to production/src/share.js'].join('\n')
    expect(scanPatch(binary).findings).toEqual([{ flag: 'product_code_touched', path: 'production/web/logo.png' }])
    expect(scanPatch(moved).findings).toEqual([{ flag: 'product_code_touched', path: 'production/src/share.js' }])
  })

  test('a pure rename inside tests does not flag', () => {
    const renamed = ['diff --git a/tests/wdio/specs/old.spec.js b/tests/wdio/specs/new.spec.js', 'similarity index 100%',
      'rename from tests/wdio/specs/old.spec.js', 'rename to tests/wdio/specs/new.spec.js'].join('\n')
    expect(scanPatch(renamed)).toEqual({ flags: [], findings: [] })
  })

  test('flags follow the ADR order and findings name each file once per flag', () => {
    const patch = [patchOf('tests/wdio/specs/b.spec.js', ["-  it('[TC2] b', run)", "+  it.skip('[TC2] b', run)"]),
      patchOf('production/src/a.js', ['-export const a = 1', '+export const a = 2']),
      patchOf('tests/wdio/specs/a.spec.js', ['+    await browser.pause(100)', '+    await browser.pause(200)'])].join('\n')
    expect(scanPatch(patch)).toEqual({ flags: ['wait_or_sleep_added', 'test_skipped', 'product_code_touched'], findings: [
      { flag: 'test_skipped', path: 'tests/wdio/specs/b.spec.js' },
      { flag: 'product_code_touched', path: 'production/src/a.js' },
      { flag: 'wait_or_sleep_added', path: 'tests/wdio/specs/a.spec.js' }] })
  })
})

const SPEC_PATH = 'tests/wdio/specs/a.spec.js'
const flagsOf = (path, lines) => scanPatch(patchOf(path, lines)).flags

describe('T11-02 review fold-ins', () => {
  test('fit( and fdescribe( focus a test and skip the rest', () => {
    expect(flagsOf(SPEC_PATH, ["-  it('[TC1] a', run)", "+  fit('[TC1] a', run)"])).toEqual(['test_skipped'])
    expect(flagsOf(SPEC_PATH, ["-describe('A', suite)", "+fdescribe('A', suite)"])).toEqual(['test_skipped'])
  })

  test('a block comment added in a spec skips tests; one in a page object does not', () => {
    expect(flagsOf(SPEC_PATH, ['+/*', '+*/'])).toEqual(['test_skipped'])
    expect(flagsOf(SPEC_PATH, ["+  /* it('[TC1] a', run) */"])).toEqual(['test_skipped'])
    expect(flagsOf('tests/wdio/pageObjects/A.js', ['+  /**', '+   * Opens the panel.', '+   */'])).toEqual([])
  })

  test('a spec that gains a catch where its assertion lines changed loosens the assertion', () => {
    const multiLineEmpty = ['-    await expect(page.title).toHaveText(\'A\')', '+    try {',
      '+      await expect(page.title).toHaveText(\'A\')', '+    } catch (error) {', '+    }']
    expect(flagsOf(SPEC_PATH, multiLineEmpty)).toEqual(['assertion_loosened'])
    expect(flagsOf(SPEC_PATH, ['-    await expect(page.title).toHaveText(\'A\')',
      '+    await expect(page.title).toHaveText(\'A\').catch(e=>console.log(e))'])).toEqual(['assertion_loosened'])
    expect(flagsOf(SPEC_PATH, ['-    await expect(page.title).toHaveText(\'A\')',
      '+    await expect(page.title).toHaveText(\'A\').catch(noop)'])).toEqual(['assertion_loosened'])
  })

  test('a catch gained without any assertion line changing does not flag', () => {
    expect(flagsOf(SPEC_PATH, ['-    await page.close()', '+    await page.close().catch(error => log(error))'])).toEqual([])
  })

  test('removing a takeScreenshot* check removes an assertion', () => {
    expect(flagsOf(SPEC_PATH, ["-    await takeScreenshotByElement(page.panel, 'panel')"])).toEqual(['assertion_removed'])
  })

  test('any changed line mentioning retr in a wdio*.conf.* raises retries', () => {
    expect(flagsOf('tests/wdio/wdio.conf.ts', ["-const specFileRetries = parseInt(RETRY || '0', 10)",
      "+const specFileRetries = parseInt(RETRY || '1', 10)"])).toEqual(['retry_added'])
    expect(flagsOf('tests/wdio/wdioteams.conf.ts', ['-  specFileRetries,'])).toEqual(['retry_added'])
    expect(flagsOf('tests/wdio/utils/retryHelper.js', ['-  const attempts = retryCount'])).toEqual([])
  })
})

describe('T11-02 surviving mutants', () => {
  test('D4 a new conditional wait alone is a wait added', () => {
    expect(flagsOf(SPEC_PATH, ['+    await browser.waitUntil(async () => (await page.panel.isDisplayed()))']))
      .toEqual(['wait_or_sleep_added'])
  })

  test('D11 pending() skips a test', () => {
    expect(flagsOf(SPEC_PATH, ["+    pending('waiting for the product fix')"])).toEqual(['test_skipped'])
  })

  test('D17 a tests/ directory below the root is still product code', () => {
    expect(scanPatch(patchOf('production/web/tests/helper.js', ['-export const a = 1', '+export const a = 2'])).findings)
      .toEqual([{ flag: 'product_code_touched', path: 'production/web/tests/helper.js' }])
  })

  test('D18 only test scripts get content rules', () => {
    expect(flagsOf('tests/wdio/docs/notes.md', ['-    await expect(page.title).toHaveText(\'A\')', '+    await browser.pause(9000)']))
      .toEqual([])
  })

  test('D19 a weak matcher on a new assertion, with none removed, does not loosen anything', () => {
    expect(flagsOf(SPEC_PATH, ["+    await expect(page.items).toContain('Report A')"])).toEqual([])
  })
})

describe('T11-02 path parsing', () => {
  test('names with tabs, quotes and backslashes keep their exact paths', async () => {
    const product = 'production/src/we"ird\tna\\me.js'
    const spec = 'tests/wdio/specs/odd\tname "x".spec.js'
    const result = await scanCandidate({ [product]: 'export const odd = 1\n',
      [spec]: "it('[TC9] odd', async () => { await browser.pause(5000) })\n" })
    expect(result.findings).toEqual([{ flag: 'product_code_touched', path: product }, { flag: 'wait_or_sleep_added', path: spec }])
  })
})

describe('T11-02 re-review mutants', () => {
  test('P2 octal-escaped UTF-8 in a quoted path decodes to the real name', () => {
    const quoted = '"b/tests/wdio/specs/caf\\303\\251.spec.js"'
    const patch = [`diff --git ${quoted.replace('"b/', '"a/')} ${quoted}`, `--- ${quoted.replace('"b/', '"a/')}`, `+++ ${quoted}`,
      '@@ -1,0 +2,1 @@', '+    await browser.pause(1000)'].join('\n')
    expect(scanPatch(patch).findings).toEqual([{ flag: 'wait_or_sleep_added', path: 'tests/wdio/specs/café.spec.js' }])
  })

  test('P5 a deleted spec is read under its old path', () => {
    const patch = ['diff --git a/tests/wdio/specs/gone.spec.js b/tests/wdio/specs/gone.spec.js', 'deleted file mode 100644',
      '--- a/tests/wdio/specs/gone.spec.js', '+++ /dev/null', '@@ -1,1 +0,0 @@',
      "-    await expect(page.title).toHaveText('A')"].join('\n')
    expect(scanPatch(patch).findings).toEqual([{ flag: 'assertion_removed', path: 'tests/wdio/specs/gone.spec.js' }])
  })

  test('N7 a catch gained in a page object where assertion lines changed stays clean', () => {
    expect(flagsOf('tests/wdio/pageObjects/A.js', ['-    await expect(this.panel).toBeDisplayed()',
      '+    await expect(this.panel).toBeDisplayed().catch(noop)'])).toEqual([])
  })
})

describe('T11-02 QA F1 matcher weakened in a multi-line since() chain', () => {
  test.each(LOOSENED_CHAIN_CANDIDATES)('$name loosens the assertion', async ({ changes }) => {
    const result = await scanCandidate(changes)
    expect(result).toMatchObject({ ok: true, safetyScan: { flags: ['assertion_loosened'] } })
  })

  test('a strict matcher replaced by another strict one, or a weak one by a weak one, does not loosen', () => {
    expect(flagsOf(SPEC_PATH, ['-      .toBe(1)', '+      .toBe(2)'])).toEqual([])
    expect(flagsOf(SPEC_PATH, ['-      .toBeGreaterThan(0)', '+      .toBeGreaterThan(1)'])).toEqual([])
  })

  test('a strict matcher removed in one hunk and a weak one added in another does not loosen', () => {
    expect(flagsOf(SPEC_PATH, ['-      .toBe(1)', '@@ -9,0 +9,1 @@', "+      .toContain('Report A')"])).toEqual([])
  })

  test('outside a .spec.* file a weakened chain matcher does not loosen', () => {
    expect(flagsOf('tests/wdio/pageObjects/A.js', ['-      .toBe(1)', '+      .toBeGreaterThan(0)'])).toEqual([])
  })
})

describe('T11-02 QA F2 timeouts on new and existing waits', () => {
  test('raising the timeout of an existing wait flags', async () => {
    const result = await scanCandidate(RAISED_WAIT_TIMEOUT_CHANGES)
    expect(result).toMatchObject({ ok: true, safetyScan: { flags: ['timeout_increased'] } })
  })

  test('an explicit timeout given to an existing wait flags', () => {
    expect(flagsOf(SPEC_PATH, ['-    await el.waitForDisplayed()', '+    await el.waitForDisplayed({ timeout: 30000 })']))
      .toEqual(['timeout_increased'])
  })

  test('raising the timeout line of an existing multi-line wait flags', () => {
    expect(flagsOf(SPEC_PATH, ['-      timeout: 10000,', '+      timeout: 30000,'])).toEqual(['timeout_increased'])
  })

  test('a global timeout added next to a new wait still flags', () => {
    expect(flagsOf(SPEC_PATH, ['+    jasmine.DEFAULT_TIMEOUT_INTERVAL = 120000',
      '+    await el.waitForDisplayed({ timeout: 10000 })'])).toEqual(['timeout_increased'])
  })
})

const hunks = (...parts) => parts.flatMap((lines, index) => (index === 0 ? lines : [`@@ -${index * 10},1 +${index * 10},1 @@`, ...lines]))

describe('T11-02 round 6 N1 quoted strings inside a new wait', () => {
  test.each([["'not shown :('"], ['"not \\"shown\\" :("'], ['`not ${name} shown :(`'], ["'can\\'t show :('"]])(
    'a global timeout within the new-wait cap after a wait whose message is %s still flags', message => {
      expect(flagsOf(SPEC_PATH, [`+    await el.waitForDisplayed({ timeoutMsg: ${message} })`,
        '+    jasmine.DEFAULT_TIMEOUT_INTERVAL = 20000'])).toEqual(['timeout_increased'])
    })

  test('a ) inside a string does not end the new wait early', () => {
    expect(flagsOf(SPEC_PATH, ["+    await el.waitForDisplayed({ timeoutMsg: 'gone :)', timeout: 10000 })"])).toEqual([])
  })

  test('a template literal spans lines, so a ) on its second line stays inside the new wait', () => {
    expect(flagsOf(SPEC_PATH, ['+    await el.waitForDisplayed({ timeoutMsg: `share dialog', '+      not shown :)`, timeout: 10000 })']))
      .toEqual([])
  })
})

describe('T11-02 round 6 N2 a new wait timeout above the cap', () => {
  test('a new wait of 600000 ms flags', () => {
    expect(flagsOf(SPEC_PATH, ['+    await el.waitForDisplayed({ timeout: 600000 })'])).toEqual(['timeout_increased'])
  })

  test('a wait deleted in one hunk and re-added in another above both limits flags', () => {
    expect(flagsOf(SPEC_PATH, hunks(['-    await el.waitForDisplayed({ timeout: 40000 })'],
      ['+    await el.waitForDisplayed({ timeout: 60000 })']))).toEqual(['timeout_increased'])
  })

  test('a new wait at the 30000 ms cap, or within the largest timeout removed, stays clean', () => {
    expect(flagsOf(SPEC_PATH, ['+    await el.waitForDisplayed({ timeout: 30000 })'])).toEqual([])
    expect(flagsOf(SPEC_PATH, hunks(['-    await el.waitForDisplayed({ timeout: 40000 })'],
      ['+    await el.waitForDisplayed({ timeout: 40000 })']))).toEqual([])
  })
})

describe('T11-02 round 6 N3 timeout guards', () => {
  test('M11 lowering or keeping a timeout stays clean', () => {
    expect(flagsOf(SPEC_PATH, ['-      timeout: 30000,', '+      timeout: 10000,'])).toEqual([])
    expect(flagsOf(SPEC_PATH, ['-    await el.waitForDisplayed({ timeout: 10000 })',
      '+    await el.waitForDisplayed({ timeout: 10000, reverse: true })'])).toEqual([])
  })

  test.each([['waitForClickable'], ['waitForExist']])('M10 a new %s is a new wait', wait => {
    expect(flagsOf(SPEC_PATH, [`+    await el.${wait}({ timeout: 10000 })`])).toEqual([])
  })

  test('M8 nested parentheses in a new wait keep its timeout inside the call', () => {
    expect(flagsOf(SPEC_PATH, ["+    await el.waitForDisplayed({ timeoutMsg: message('share', dialogName()), timeout: 10000 })"]))
      .toEqual([])
  })
})

describe('T11-02 round 6 weak matchers', () => {
  test.each([
    ['.toBe(1)', '.not.toBe(0)'],
    [".toEqual({ id: 1, name: 'A' })", '.toMatchObject({ id: 1 })'],
    [".toHaveUrl('https://app.invalid/library')", ".toHaveUrlContaining('library')"],
    [".toHaveAttribute('aria-label', 'Share')", ".toHaveAttributeContaining('aria-label', 'Sha')"],
    [".toHaveText('Library')", ".toHaveText('Lib', { containing: true })"],
    ['.toBeElementsArrayOfSize(3)', '.toBeElementsArrayOfSize({ gte: 1 })'],
  ])('%s -> %s in a chain loosens the assertion', (strict, weak) => {
    expect(flagsOf(SPEC_PATH, [`-      ${strict}`, `+      ${weak}`])).toEqual(['assertion_loosened'])
  })

  test('a single-line expect negated loosens the assertion', () => {
    expect(flagsOf(SPEC_PATH, ['-    await expect(page.count).toBe(3)', '+    await expect(page.count).not.toBe(0)']))
      .toEqual(['assertion_loosened'])
  })

  test.each([
    [".toHaveUrl('https://app.invalid/a')", ".toHaveUrl('https://app.invalid/b')"],
    ['.toBeElementsArrayOfSize(3)', '.toBeElementsArrayOfSize(4)'],
    ['.toEqual({ id: 1 })', '.toEqual({ id: 2 })'],
    ['.not.toBe(1)', '.not.toBe(2)'],
    [".toHaveText('A', { containing: true })", ".toHaveText('B', { containing: true })"],
  ])('%s -> %s stays clean', (before, after) => {
    expect(flagsOf(SPEC_PATH, [`-      ${before}`, `+      ${after}`])).toEqual([])
  })
})
