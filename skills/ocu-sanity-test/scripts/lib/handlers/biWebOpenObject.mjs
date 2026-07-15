// BI Web: from the welcome page, enter a project, browse a folder, open an object by name,
// and verify expected content text. Live-walked on stg-env-58397:
//   - all navigation is DOM-clicks on EXACT-text anchors (`find text` can hit tile descriptions).
//   - first project entry may show an interstitial login page that is submit-only (session carries
//     credentials) — click `input[type=submit]` when it appears; later entries go straight to Home.
//   - object rendering is SLOW (~25s for a dashboard) — poll innerText for the expected content.
//   - browser BACK breaks BI Web (POST navigation -> chrome-error) — each open starts from the
//     welcome page by re-opening the BI Web URL (session held, no re-login).
import { evalValue } from './domHelpers.mjs'
import { waitForAuthenticatedHome } from './oidcWait.mjs'

const UID_GONE = `!document.querySelector('#Uid')`

function clickAnchorExpr(text) {
  return `(() => {
    const n=s=>(s||'').replace(/\\s+/g,' ').trim();
    for(const e of document.querySelectorAll('a')){
      if(n(e.textContent)===${JSON.stringify(text)} && e.getBoundingClientRect().width>0){e.click();return true;}}
    return false;})()`
}

const INTERSTITIAL = `(!!document.querySelector('input[type=submit]') && !document.querySelector('#Uid') && /Login/.test(document.title))`
const FULL_LOGIN = `(!!document.querySelector('#Uid') && /Login/.test(document.title))`
const PROJECT_ALIASES = {
  'Platform Analysis': 'Platform Analytics',
}

export function resolveBiWebProjectName(name) {
  return PROJECT_ALIASES[name] || name
}

export function resolveBiWebFolderName(name) {
  return name ?? 'Shared Reports'
}

export async function biWebOpenObject(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })
  const fail = (where) => ({ status: 'fail', actual: `biWebOpenObject failed at ${where}` })
  const project = resolveBiWebProjectName(args.project ?? 'Consolidated Education Project')
  const folder = resolveBiWebFolderName(args.folder)

  // 1. start from the welcome page (re-open; session held; back-nav is unsafe in BI Web).
  run(['open', args.url, ...(ctx.headed ? ['--headed'] : [])])
  run(['wait', '--load', 'networkidle'])
  run(['wait', '1500'])

  // 2. enter the project (conditional submit-only interstitial on first entry).
  if (evalValue(ctx, clickAnchorExpr(project)) !== true) return fail(`project link "${project}"`)
  run(['wait', '--load', 'networkidle'])
  run(['wait', '2000'])
  // Interstitial shapes differ per env: stg = submit-only (session carries creds); tec labs = a
  // FULL #Uid/#Pwd project-login form. Handle both. (First submit input is the Login button; the
  // second is Guest.)
  const authMode = ctx.config?.authMode ?? 'form'
  const fullLogin = evalValue(ctx, FULL_LOGIN) === true
  if (fullLogin && authMode === 'oidc') {
    // OIDC: the #Uid/#Pwd form cannot be filled by the script (no password held). Wait for the
    // operator to complete the login, or for the session to SSO-clear the form.
    const r = await waitForAuthenticatedHome(ctx, UID_GONE, `BI Web project login for ${project}`)
    if (r.status !== 'ok') return r
    run(['wait', '2000'])
  } else if (fullLogin) {
    if (run(['fill', '#Uid', args.user]).status !== 0) return fail('project login Uid fill')
    if (run(['fill', '#Pwd', args.pass]).status !== 0) return fail('project login Pwd fill')
    run(['click', 'input[type=submit]'])
    run(['wait', '--load', 'networkidle'])
    run(['wait', '2000'])
  } else if (evalValue(ctx, INTERSTITIAL) === true) {
    run(['click', 'input[type=submit]'])
    run(['wait', '--load', 'networkidle'])
    run(['wait', '2000'])
  }

  // 3. Target folder.
  if (evalValue(ctx, clickAnchorExpr(folder)) !== true) return fail(`${folder} link`)
  run(['wait', '--load', 'networkidle'])
  run(['wait', '2000'])

  // 4. open the object and poll for its content (rendering can take ~25s+).
  if (evalValue(ctx, clickAnchorExpr(args.name)) !== true) return fail(`object link "${args.name}"`)
  run(['wait', '--load', 'networkidle'])
  const expect = args.expectText ?? args.name
  for (let i = 0; i < 30; i++) {
    const hit = run(['eval', `(document.body.innerText||'').includes(${JSON.stringify(expect)})`])
    if ((hit.stdout || '').includes('true')) return { status: 'ok', text: expect }
    run(['wait', '2000'])
  }
  return { status: 'fail', actual: `"${expect}" never appeared in ${args.name}` }
}
