// skills/library-language-users/scripts/lib/browserSetLanguage.mjs
import { runCommand as defaultRun } from './agentBrowser.mjs'
import { LIBRARY_PREFS } from './selectors.mjs'

// MSTR's My-Language option is a custom widget that ignores agent-browser's synthetic
// click but responds to a real mouse-event sequence. Dispatch the sequence on the option
// (identified by its data-value = the language's REST id). Returns 'ok' / 'NOTFOUND'.
export function buildSelectOptionJs(optionSelector) {
  return `(() => { const o=document.querySelector('${optionSelector}'); if(!o) return 'NOTFOUND'; for (const t of ['pointerover','mouseover','pointerdown','mousedown','pointerup','mouseup','click']) o.dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true,view:window})); return 'ok'; })()`
}

// Model A: set the user's My Language to a BASE language via the Library GUI, then
// re-open Preferences and read it back to confirm it persisted. Deterministic — AI only
// engages if a step throws.
export async function setMyLanguage({
  baseUrl,
  username,
  password,
  languageName,
  languageId,
  screenshotPath,
  headed = false,
  runCommand = defaultRun,
  selectors = LIBRARY_PREFS,
}) {
  const run = (argv) => {
    const r = runCommand(argv)
    if (r.status !== 0) throw new Error(`${argv.join(' ')} failed: ${r.stderr || r.stdout || `exit ${r.status}`}`)
    return r
  }
  const tryRun = (argv, opts) => runCommand(argv, opts) // best-effort; ignore non-zero exit

  // The home is slow to become interactive: navbar-account exists in the DOM before its
  // handler is wired, so an early click no-ops (or a re-render closes the just-opened
  // menu). Click, then poll for the preferences item; re-click only if it never appeared.
  const openAccountMenu = () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      run(['click', selectors.accountButton])
      for (let poll = 0; poll < 8; poll++) {
        if (runCommand(['eval', selectors.prefItemPresentJs]).stdout.trim() === 'true') return
      }
    }
    throw new Error(`Account menu item ${selectors.preferencesItem} did not appear after retries`)
  }

  const openPreferences = () => {
    openAccountMenu()
    run(['click', selectors.preferencesItem])
    run(['wait', selectors.languageSelect])
  }

  // 1. login (self-signed cert needs --ignore-certificate-errors at launch)
  const openArgs = ['open', `${baseUrl}/`, '--args', '--ignore-certificate-errors']
  if (headed) openArgs.push('--headed')
  run(openArgs)
  run(['wait', selectors.username])
  run(['fill', selectors.username, username])
  run(['fill', selectors.password, password])
  run(['click', selectors.loginButton])

  // 2. wait for the (slow) home, then dismiss the first-run onboarding overlay if present
  run(['wait', '--fn', selectors.homeReadyFn])
  tryRun(['click', selectors.onboardingSkip])

  // 3. open preferences, select the base language (via event dispatch), save
  openPreferences()
  run(['click', selectors.languageSelect]) // open the dropdown
  const optionSelector = `${selectors.languageOptionPrefix}[data-value="${languageId}"]`
  run(['wait', '--fn', `!!document.querySelector('${optionSelector}')`]) // a fresh user's dropdown renders options lazily
  const sel = run(['eval', buildSelectOptionJs(optionSelector)])
  if (sel.stdout.includes('NOTFOUND')) {
    throw new Error(`My Language option for "${languageName}" (id ${languageId}) was not found in the dropdown`)
  }
  run(['wait', '800']) // let the widget apply the selection before saving
  run(['click', selectors.saveButton])

  // 4. re-open preferences, open the dropdown, capture evidence (best-effort), then verify
  // the TARGET option is selected. Checked by data-value + aria-selected (the REST object
  // id), which is language-INDEPENDENT — the displayed name localizes once a non-English
  // language is chosen (e.g. "中文(简体)"), so comparing display text would false-fail.
  // Screenshot is taken before the assertion so a real mismatch still leaves evidence.
  openPreferences()
  run(['click', selectors.languageSelect])
  run(['wait', '--fn', `!!document.querySelector('${optionSelector}')`])
  tryRun(['screenshot', screenshotPath], { timeoutMs: 30000 })
  const out = run(['eval', `document.querySelector('${optionSelector}')?.getAttribute('aria-selected')`])
  if (out.stdout.trim().replace(/^"|"$/g, '') !== 'true') {
    throw new Error(`My Language verification failed: option ${languageId} not selected (aria-selected=${out.stdout.trim()})`)
  }
  return { status: 'ok', value: languageId, screenshot: screenshotPath }
}
