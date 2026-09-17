// Idempotent Library login preamble. If the Library shell and its New action are already reachable,
// e.g. a prior part authenticated the session, do nothing. Otherwise wait for a complete semantic
// login control set, submit credentials, then wait for the full Library home to render.
import { evalValue } from './domHelpers.mjs'
import { waitForAuthenticatedHome } from './oidcWait.mjs'

const LIBRARY_HOME_PRESENT = `(function(){
const __ocuLibraryHome=true;
const visible=(el)=>{const r=el&&el.getBoundingClientRect();return !!(r&&r.width>0&&r.height>0)};
const name=(el)=>((el.getAttribute&&el.getAttribute('aria-label'))||el.innerText||el.textContent||'').replace(/\\s+/g,' ').trim().toLowerCase();
const newNames=['create new','new','新建'];
const newAction=Array.from(document.querySelectorAll('button,[role="button"]')).some((el)=>visible(el)&&newNames.includes(name(el)));
return !!document.querySelector('main,[role="main"]')&&newAction;
})()`
const LOGIN_CONTROL_ATTEMPTS = 120
const LOGIN_CONTROL_INTERVAL_MS = 1000
const LOGIN_SURFACE = `(function(){
const __ocuLoginSurface=true;
const esc=(value)=>CSS.escape(String(value));
const visible=(el)=>{const r=el&&el.getBoundingClientRect();return !!(r&&r.width>0&&r.height>0)};
const by=(selectors)=>selectors.map((selector)=>document.querySelector(selector)).find(visible);
const fromLabel=(words)=>Array.from(document.querySelectorAll('label')).map((label)=>{
  const text=(label.innerText||label.textContent||'').trim().toLowerCase();
  if(!words.some((word)=>text.includes(word)))return null;
  return label.control||(label.htmlFor&&document.getElementById(label.htmlFor))||label.querySelector('input');
}).find(visible);
const locator=(el)=>{
  if(!el)return null;
  if(el.id)return '#'+esc(el.id);
  for(const attr of ['autocomplete','name','formcontrolname','data-testid','aria-label']){
    const value=el.getAttribute(attr);if(value)return '['+attr+'="'+esc(value)+'"]';
  }
  if(el.matches('button[type="submit"],input[type="submit"]'))return el.tagName==='INPUT'?'input[type="submit"]':'button[type="submit"]';
  return null;
};
const user=by(['#username','input[autocomplete="username"]','input[name="username"]','input[name="userName"]','input[formcontrolname="username"]'])||fromLabel(['user name','username']);
const password=by(['#password','input[type="password"]'])||fromLabel(['password']);
const submit=by(['#loginButton','button[type="submit"]','input[type="submit"]'])||Array.from(document.querySelectorAll('button')).find((button)=>visible(button)&&/log in with credentials|sign in/i.test(button.innerText||button.textContent||''));
const controls={user:locator(user),password:locator(password),submit:locator(submit)};
return controls.user&&controls.password&&controls.submit?controls:null;
})()`

function resolveLoginControls(ctx) {
  const controls = evalValue(ctx, LOGIN_SURFACE)
  if (controls?.user && controls?.password && controls?.submit) return controls
  return null
}

async function waitForLoginControls(ctx) {
  for (let attempt = 0; attempt < LOGIN_CONTROL_ATTEMPTS; attempt++) {
    if (evalValue(ctx, LIBRARY_HOME_PRESENT) === true) return { home: true }
    const controls = resolveLoginControls(ctx)
    if (controls) return controls
    ctx.runCommand(['wait', String(LOGIN_CONTROL_INTERVAL_MS)], { cwd: ctx.runDir })
  }
  return null
}

export async function ensureLoggedIn(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  // Already on the home page (logged in) — nothing to do.
  if (evalValue(ctx, LIBRARY_HOME_PRESENT) === true) return { status: 'ok' }

  // Open the Library URL (launches/loads the browser in the requested headed mode).
  run(['open', args.url, ...(ctx.headed ? ['--headed'] : [])])
  run(['wait', '--load', 'networkidle'])

  // OIDC: the operator finishes the identity-provider login by hand; poll for the home.
  if ((ctx.config?.authMode ?? 'form') === 'oidc') {
    return waitForAuthenticatedHome(ctx, LIBRARY_HOME_PRESENT, `Library home for ${args.url}`)
  }

  // Wait for all controls, then interact with each discovered semantic locator.
  const controls = await waitForLoginControls(ctx)
  if (controls?.home) return { status: 'ok' }
  if (!controls) return { status: 'fail', actual: 'login controls did not fully appear in time' }
  if (run(['fill', controls.user, args.user]).status !== 0) return { status: 'fail', actual: 'username fill failed' }
  if (run(['fill', controls.password, args.pass]).status !== 0) return { status: 'fail', actual: 'password fill failed' }
  if (run(['click', controls.submit]).status !== 0) return { status: 'fail', actual: 'login button click failed' }
  run(['wait', '--load', 'networkidle'])

  const homeLabel = `Library home for ${args.url}`
  return waitForAuthenticatedHome(ctx, LIBRARY_HOME_PRESENT, homeLabel, {
    prompt: 'Waiting for',
    failure: `${homeLabel} did not appear after form login`,
  })
}
