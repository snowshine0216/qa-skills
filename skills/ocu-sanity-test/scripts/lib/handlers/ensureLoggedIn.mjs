// Idempotent Library login preamble. If the home is already reachable (Create New present) — e.g. a
// prior part in the full journey already logged in — do nothing. Otherwise open the Library URL and
// submit credentials. This lets a part run standalone cold AND as a continuation in one session
// without a duplicate-login failure (re-opening the URL when authenticated has no #username field).
// Mirrors part1-dashboard.json's inline login steps (CSS #username/#password/#loginButton).
import { evalValue } from './domHelpers.mjs'
import { waitForAuthenticatedHome } from './oidcWait.mjs'

const CREATE_NEW_PRESENT = `!!document.querySelector('[aria-label="Create New"]')`
const LOGIN_FORM_PRESENT = `!!document.querySelector('#username')`

export async function ensureLoggedIn(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  // Already on the home page (logged in) — nothing to do.
  if (evalValue(ctx, CREATE_NEW_PRESENT) === true) return { status: 'ok' }

  // Open the Library URL (launches/loads the browser in the requested headed mode).
  run(['open', args.url, ...(ctx.headed ? ['--headed'] : [])])
  run(['wait', '--load', 'networkidle'])

  // OIDC: the operator finishes the identity-provider login by hand; poll for the home.
  if ((ctx.config?.authMode ?? 'form') === 'oidc') {
    return waitForAuthenticatedHome(ctx, CREATE_NEW_PRESENT, `Library home for ${args.url}`)
  }

  // Submit credentials only if the login form rendered (a valid session redirects straight to home).
  if (evalValue(ctx, LOGIN_FORM_PRESENT) === true) {
    if (run(['fill', '#username', args.user]).status !== 0) return { status: 'fail', actual: 'username fill failed' }
    if (run(['fill', '#password', args.pass]).status !== 0) return { status: 'fail', actual: 'password fill failed' }
    if (run(['click', '#loginButton']).status !== 0) return { status: 'fail', actual: 'login button click failed' }
    run(['wait', '--load', 'networkidle'])
  }

  if (run(['wait', '--fn', CREATE_NEW_PRESENT]).status !== 0) {
    return { status: 'fail', actual: 'home (Create New) did not appear after login' }
  }
  return { status: 'ok' }
}
