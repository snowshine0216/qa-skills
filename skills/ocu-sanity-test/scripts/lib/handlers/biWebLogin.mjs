// BI Web (/MicroStrategy/servlet/mstrWeb) server login. Live-walked on stg-env-58397:
// form = #Uid / #Pwd / submit input with NUMERIC id "3054" (unusable as a CSS #id selector) —
// target `input[type=submit]` instead. Skips login when the session already shows the welcome
// project list. Success = project links present (no #Uid).
import { evalValue } from './domHelpers.mjs'
import { waitForAuthenticatedHome } from './oidcWait.mjs'

const WELCOME_PRESENT = `!document.querySelector('#Uid') && /WELCOME|Home/.test(document.title)`

export async function biWebLogin(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  run(['open', args.url, ...(ctx.headed ? ['--headed'] : [])])
  if (run(['wait', '--load', 'networkidle']).status !== 0) return { status: 'fail', actual: 'BI Web did not load' }
  run(['wait', '2000'])

  // OIDC: BI Web usually SSOs from the Library session; if not, the operator finishes the IdP login
  // by hand. Either way, poll for the welcome/home rather than filling a credential form.
  if ((ctx.config?.authMode ?? 'form') === 'oidc') {
    if (evalValue(ctx, WELCOME_PRESENT) === true) return { status: 'ok' }
    return waitForAuthenticatedHome(ctx, WELCOME_PRESENT, `BI Web home for ${args.url}`)
  }

  const hasLogin = run(['eval', `!!document.querySelector('#Uid')`])
  if ((hasLogin.stdout || '').includes('true')) {
    if (run(['fill', '#Uid', args.user]).status !== 0) return { status: 'fail', actual: 'Uid fill failed' }
    if (run(['fill', '#Pwd', args.pass]).status !== 0) return { status: 'fail', actual: 'Pwd fill failed' }
    if (run(['click', 'input[type=submit]']).status !== 0) return { status: 'fail', actual: 'Login submit failed' }
    run(['wait', '--load', 'networkidle'])
    run(['wait', '2000'])
  }

  const welcome = run(['wait', '--fn', WELCOME_PRESENT])
  if (welcome.status !== 0) return { status: 'fail', actual: 'BI Web welcome/home did not appear after login' }
  return { status: 'ok' }
}
