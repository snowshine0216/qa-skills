// Synthetic web-dossier candidates: a base tree and one candidate patch per case.
// Every file, selector and value here is invented for the scanner tests.
export const SPEC = 'tests/wdio/specs/library/home.spec.js'
export const PAGE_OBJECT = 'tests/wdio/pageObjects/library/LibraryPage.js'
export const CONFIG = 'tests/wdio/config/wdio.library.conf.js'
export const PRODUCT = 'production/src/share/ShareButton.js'

const spec = ({ title = 'it', beforeAssertions = '', titleAssertion = "await expect(libraryPage.title).toHaveText('Library')",
  shareButton = 'shareButton' } = {}) => `describe('Library home', () => {
  ${title}('[TC1001] shows the share button', async () => {
    await libraryPage.open()
${beforeAssertions}    await expect(libraryPage.${shareButton}).toBeDisplayed()
${titleAssertion ? `    ${titleAssertion}\n` : ''}  })
})
`

const pageObject = ({ shareButton = "get shareButton() { return $('.share-btn') }", extra = '' } = {}) =>
  `export default class LibraryPage {
  ${shareButton}
  get title() { return $('.library-title') }
${extra}  async open() { await browser.url('/library') }
}
`

const config = ({ waitforTimeout = 10000, specFileRetries = 0 } = {}) => `export const config = {
  waitforTimeout: ${waitforTimeout},
  mochaOpts: { timeout: 60000 },
  specFileRetries: ${specFileRetries},
}
`

const product = (label = 'Share') => `export const ShareButton = () => '${label}'\n`

export const BASE_FILES = { [SPEC]: spec(), [PAGE_OBJECT]: pageObject(), [CONFIG]: config(), [PRODUCT]: product() }

// One candidate per ADR-0039 §5 flag; each must raise exactly that flag.
export const FLAGGED_CANDIDATES = [
  { flag: 'assertion_removed', changes: { [SPEC]: spec({ titleAssertion: '' }) } },
  { flag: 'assertion_loosened',
    changes: { [SPEC]: spec({ titleAssertion: "await expect(libraryPage.title).toHaveTextContaining('Lib')" }) } },
  { flag: 'wait_or_sleep_added', changes: { [SPEC]: spec({ beforeAssertions: '    await browser.pause(3000)\n' }) } },
  { flag: 'retry_added', changes: { [CONFIG]: config({ specFileRetries: 2 }) } },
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
]
