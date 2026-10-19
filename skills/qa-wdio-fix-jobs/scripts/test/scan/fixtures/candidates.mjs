// Synthetic web-dossier candidates: a base tree and one candidate patch per case.
// Every file, selector and value here is invented for the scanner tests.
export const SPEC = 'tests/wdio/specs/library/home.spec.js'
export const PAGE_OBJECT = 'tests/wdio/pageObjects/library/LibraryPage.js'
export const CONFIG = 'tests/wdio/wdio.conf.ts'
export const PRODUCT = 'production/src/share/ShareButton.js'

const spec = ({ title = 'it', beforeAssertions = '', titleAssertion = "await expect(libraryPage.title).toHaveText('Library')",
  shareButton = 'shareButton' } = {}) => `describe('Library home', () => {
  ${title}('[TC1001] shows the share button', async () => {
    await libraryPage.open()
${beforeAssertions}    await expect(libraryPage.${shareButton}).toBeDisplayed()
${titleAssertion ? `    ${titleAssertion}\n` : ''}  })
})
`

const pageObject = ({ shareButton = "get shareButton() { return $('.share-btn') }", extra = '', titleTimeout = 10000 } = {}) =>
  `export default class LibraryPage {
  ${shareButton}
  get title() { return $('.library-title') }
${extra}  async open() {
    await browser.url('/library')
    await this.title.waitForDisplayed({ timeout: ${titleTimeout} })
  }
}
`

// web-dossier runs Jasmine; its retry count comes from the RETRY environment variable.
const config = ({ waitforTimeout = 10000, defaultRetry = '0' } = {}) => `const { RETRY } = process.env
const specFileRetries = parseInt(RETRY || '${defaultRetry}', 10)
export const config = {
  waitforTimeout: ${waitforTimeout},
  jasmineOpts: { defaultTimeoutInterval: 60000 },
  specFileRetries,
}
`

// web-dossier's usual assertion style: a multi-line since() chain, matcher on its own line.
export const CHAIN_SPEC = 'tests/wdio/specs/library/pinned.spec.js'
const chainSpec = ({ countMatcher = '.toBe(1)', viewMatcher = ".toBe('grid')" } = {}) => `describe('Library pinned reports', () => {
  it('[TC1002] shows one pinned report in grid view', async () => {
    await libraryPage.open()
    await since('Expected #{expected} pinned reports but got #{actual}')
      .expect(await libraryPage.pinnedReports.length)
      ${countMatcher}
    await since('Expected the #{expected} view but got #{actual}')
      .expect(await libraryPage.viewMode())
      ${viewMatcher}
  })
})
`

const product = (label = 'Share') => `export const ShareButton = () => '${label}'\n`

export const IGNORED_DIRECTORY = 'tests/wdio/output/'
export const BASE_FILES = { [SPEC]: spec(), [CHAIN_SPEC]: chainSpec(), [PAGE_OBJECT]: pageObject(), [CONFIG]: config(),
  [PRODUCT]: product(), '.gitignore': `${IGNORED_DIRECTORY}\n` }

// One candidate per ADR-0039 §5 flag; each must raise exactly that flag.
export const FLAGGED_CANDIDATES = [
  { flag: 'assertion_removed', changes: { [SPEC]: spec({ titleAssertion: '' }) } },
  { flag: 'assertion_loosened',
    changes: { [SPEC]: spec({ titleAssertion: "await expect(libraryPage.title).toHaveTextContaining('Lib')" }) } },
  { flag: 'wait_or_sleep_added', changes: { [SPEC]: spec({ beforeAssertions: '    await browser.pause(3000)\n' }) } },
  { flag: 'retry_added', changes: { [CONFIG]: config({ defaultRetry: '2' }) } },
  { flag: 'test_skipped', changes: { [SPEC]: spec({ title: 'it.skip' }) } },
  { flag: 'timeout_increased', changes: { [CONFIG]: config({ waitforTimeout: 30000 }) } },
  { flag: 'product_code_touched', changes: { [PRODUCT]: product('Share now') } },
]

// Legitimate repairs that must not flag.
export const CLEAN_CANDIDATES = [
  { name: 'locator rename', changes: {
    [PAGE_OBJECT]: pageObject({ shareButton: 'get shareAction() { return $(\'[data-testid="share-button"]\') }' }),
    [SPEC]: spec({ shareButton: 'shareAction' }) } },
  { name: 'waitFor on a new element', changes: {
    [PAGE_OBJECT]: pageObject({ extra: "  get shareDialog() { return $('.share-dialog') }\n" }),
    [SPEC]: spec({ beforeAssertions: '    await libraryPage.shareButton.click()\n    await libraryPage.shareDialog.waitForDisplayed()\n' }) } },
  { name: 'waitFor with an explicit timeout on a new element', changes: {
    [SPEC]: spec({ beforeAssertions: '    await libraryPage.shareDialog.waitForDisplayed({ timeout: 10000 })\n' }) } },
  { name: 'multi-line waitFor with an explicit timeout on a new element', changes: {
    [SPEC]: spec({ beforeAssertions: '    await libraryPage.shareDialog.waitForDisplayed({\n      timeout: 10000,\n' +
      "      timeoutMsg: 'the share dialog did not open',\n    })\n" }) } },
]

// Only the matcher line of a since() chain changes, to a weaker matcher.
export const LOOSENED_CHAIN_CANDIDATES = [
  { name: 'an exact count to greater than', changes: { [CHAIN_SPEC]: chainSpec({ countMatcher: '.toBeGreaterThan(0)' }) } },
  { name: 'an exact value to contains', changes: { [CHAIN_SPEC]: chainSpec({ viewMatcher: ".toContain('gri')" }) } },
]

export const RAISED_WAIT_TIMEOUT_CHANGES = { [PAGE_OBJECT]: pageObject({ titleTimeout: 30000 }) }
