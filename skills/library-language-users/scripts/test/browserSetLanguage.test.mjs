// skills/library-language-users/scripts/test/browserSetLanguage.test.mjs
import { describe, it, expect } from 'vitest'
import { setMyLanguage, buildSelectOptionJs } from '../lib/browserSetLanguage.mjs'

const SEL = {
  username: '#username',
  password: '#password',
  loginButton: '#loginButton',
  homeReadyFn: 'HOMEFN',
  onboardingSkip: '.onboard-skip',
  accountButton: '#acct',
  preferencesItem: '#prefs',
  prefItemPresentJs: 'PREFJS',
  languageSelect: '#lang-select',
  languageOptionPrefix: '.lang-opt',
  saveButton: '#save',
}

const OPT = '.lang-opt[data-value="LID123"]'
const OPT_PRESENT_FN = `!!document.querySelector('${OPT}')`
const ARIA_SELECTED_JS = `document.querySelector('${OPT}')?.getAttribute('aria-selected')`

function mockRun({ ariaSelected = 'true', prefPresent = 'true', dispatchResult = 'ok', failOn = null } = {}) {
  const calls = []
  const runCommand = (argv) => {
    calls.push(argv)
    if (failOn && failOn(argv)) return { status: 1, stdout: '', stderr: 'boom' }
    if (argv[0] === 'eval' && argv[1] === SEL.prefItemPresentJs) return { status: 0, stdout: `${prefPresent}\n`, stderr: '' }
    if (argv[0] === 'eval' && argv[1].includes('aria-selected')) return { status: 0, stdout: `"${ariaSelected}"\n`, stderr: '' }
    if (argv[0] === 'eval' && argv[1].includes('dispatchEvent')) return { status: 0, stdout: `"${dispatchResult}"\n`, stderr: '' }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runCommand, calls }
}

const BASE_ARGS = {
  baseUrl: 'https://h/MicroStrategyLibrary',
  username: 'aexpm_en-IN',
  password: '1',
  languageName: 'English (India)',
  languageId: 'LID123',
  screenshotPath: '/tmp/shot.png',
  selectors: SEL,
}

describe('setMyLanguage', () => {
  it('logs in, dismisses onboarding, selects the base by data-value, saves, verifies by aria-selected', async () => {
    const { runCommand, calls } = mockRun()
    const res = await setMyLanguage({ ...BASE_ARGS, runCommand })
    expect(res).toEqual({ status: 'ok', value: 'LID123', screenshot: '/tmp/shot.png' })
    expect(calls).toEqual([
      ['open', 'https://h/MicroStrategyLibrary/', '--args', '--ignore-certificate-errors'],
      ['wait', '#username'],
      ['fill', '#username', 'aexpm_en-IN'],
      ['fill', '#password', '1'],
      ['click', '#loginButton'],
      ['wait', '--fn', 'HOMEFN'],
      ['click', '.onboard-skip'], // best-effort onboarding dismissal
      ['click', '#acct'], // open account menu
      ['eval', 'PREFJS'], // poll: preferences item present?
      ['click', '#prefs'],
      ['wait', '#lang-select'],
      ['click', '#lang-select'], // open dropdown
      ['wait', '--fn', OPT_PRESENT_FN], // wait for option to render
      ['eval', buildSelectOptionJs(OPT)], // event-dispatch selection
      ['wait', '800'],
      ['click', '#save'],
      ['click', '#acct'], // re-open to verify
      ['eval', 'PREFJS'],
      ['click', '#prefs'],
      ['wait', '#lang-select'],
      ['click', '#lang-select'], // open dropdown to read selection
      ['wait', '--fn', OPT_PRESENT_FN],
      ['screenshot', '/tmp/shot.png'], // best-effort evidence, before the assertion
      ['eval', ARIA_SELECTED_JS], // verify by aria-selected (language-independent)
    ])
  })

  it('polls until the account menu actually shows the preferences item', async () => {
    let evalCalls = 0
    const calls = []
    const runCommand = (argv) => {
      calls.push(argv)
      if (argv[0] === 'eval' && argv[1] === SEL.prefItemPresentJs) {
        evalCalls += 1
        return { status: 0, stdout: evalCalls >= 3 ? 'true\n' : 'false\n', stderr: '' }
      }
      if (argv[0] === 'eval' && argv[1].includes('aria-selected')) return { status: 0, stdout: '"true"\n', stderr: '' }
      if (argv[0] === 'eval' && argv[1].includes('dispatchEvent')) return { status: 0, stdout: '"ok"\n', stderr: '' }
      return { status: 0, stdout: '', stderr: '' }
    }
    const res = await setMyLanguage({ ...BASE_ARGS, runCommand })
    expect(res.status).toBe('ok')
    const prefPolls = calls.filter((c) => c[0] === 'eval' && c[1] === SEL.prefItemPresentJs).length
    expect(prefPolls).toBeGreaterThanOrEqual(3) // polled past the initial false readings
  })

  it('passes --headed to open when headed is true', async () => {
    const { runCommand, calls } = mockRun()
    await setMyLanguage({ ...BASE_ARGS, headed: true, runCommand })
    expect(calls[0]).toEqual(['open', 'https://h/MicroStrategyLibrary/', '--args', '--ignore-certificate-errors', '--headed'])
  })

  it('tolerates the onboarding dismissal failing (best-effort, no throw)', async () => {
    const { runCommand } = mockRun({ failOn: (a) => a[0] === 'click' && a[1] === '.onboard-skip' })
    const res = await setMyLanguage({ ...BASE_ARGS, runCommand })
    expect(res.status).toBe('ok')
  })

  it('still succeeds if the (best-effort) screenshot fails', async () => {
    const { runCommand } = mockRun({ failOn: (a) => a[0] === 'screenshot' })
    const res = await setMyLanguage({ ...BASE_ARGS, runCommand })
    expect(res.status).toBe('ok')
  })

  it('throws naming a failed strict command', async () => {
    const { runCommand } = mockRun({ failOn: (a) => a[0] === 'click' && a[1] === '#loginButton' })
    await expect(setMyLanguage({ ...BASE_ARGS, runCommand })).rejects.toThrow(/click #loginButton failed: boom/)
  })

  it('throws when the target option is not selected after save (aria-selected != true)', async () => {
    const { runCommand } = mockRun({ ariaSelected: 'false' })
    await expect(setMyLanguage({ ...BASE_ARGS, runCommand })).rejects.toThrow(/verification failed.*LID123.*not selected/i)
  })

  it('throws if the language option is not present in the dropdown (NOTFOUND)', async () => {
    const runCommand = (argv) => {
      if (argv[0] === 'eval' && argv[1] === SEL.prefItemPresentJs) return { status: 0, stdout: 'true\n', stderr: '' }
      if (argv[0] === 'eval' && argv[1].includes('dispatchEvent')) return { status: 0, stdout: '"NOTFOUND"\n', stderr: '' }
      return { status: 0, stdout: '', stderr: '' }
    }
    await expect(setMyLanguage({ ...BASE_ARGS, runCommand })).rejects.toThrow(/option for "English \(India\)".*not found/)
  })
})
