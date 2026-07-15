export const REQUIRED = {
  urls: ['LIBRARY_URL', 'WEB_URL', 'MOBILE_URL'],
  primary: ['OCU_USER', 'OCU_PASSWORD'],
  mobile: ['OCU_MOBILE_USER', 'OCU_MOBILE_PASSWORD'],
}

function boolFlag(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').toLowerCase())
}

function joinUrl(base, path) {
  return `${String(base).replace(/\/+$/, '')}${path}`
}

function libraryApiBase(url) {
  return String(url).replace(/\/app\/?$/, '')
}

const DEFAULT_PARTS = ['part1-dashboard', 'part2-report', 'part3-web', 'part4-mobile']

// Which run inputs are actually required depends on the auth mode (form vs oidc) and which parts
// will run. Interactive OIDC types no password; a run that skips a part needs none of that part's
// inputs. Called with no opts ⇒ all base parts + form mode ⇒ the original full-run requirement set.
export function validateConfig(env, opts = {}) {
  const catchErrorDetect = boolFlag(env.CatchErrorDetect || env.CATCH_ERROR_DETECT)
  const authMode = String(env.OCU_AUTH_MODE ?? 'form').trim().toLowerCase() === 'oidc' ? 'oidc' : 'form'
  const parts = opts.partsToRun ?? DEFAULT_PARTS
  const runsWeb = parts.includes('part3-web')
  const runsMobile = parts.includes('part4-mobile')

  const missing = []
  if (!env.LIBRARY_URL) missing.push('LIBRARY_URL')
  if (runsWeb && !env.WEB_URL) missing.push('WEB_URL')
  if (runsMobile && !env.MOBILE_URL) missing.push('MOBILE_URL')
  if (!env.OCU_USER) missing.push('OCU_USER')
  // authMode only governs the browser login (Library + BI Web). Mobile Server (Part 4) is a REST
  // admin check using HTTP Basic auth — not OIDC — so its credentials are always required when it runs.
  if (authMode === 'form' && !env.OCU_PASSWORD) missing.push('OCU_PASSWORD')
  if (runsMobile) {
    if (!env.OCU_MOBILE_USER) missing.push('OCU_MOBILE_USER')
    if (!env.OCU_MOBILE_PASSWORD) missing.push('OCU_MOBILE_PASSWORD')
  }
  if (catchErrorDetect && !env.OCU_P5_DASHBOARD_URL) missing.push('OCU_P5_DASHBOARD_URL')
  if (missing.length > 0) {
    throw new Error(
      `Missing required run inputs: ${missing.join(', ')}.\n` +
        `Provide before each run:\n` +
        `- URLs: LIBRARY_URL, WEB_URL, MOBILE_URL\n` +
        `- Primary account (Parts 1-3): OCU_USER, OCU_PASSWORD\n` +
        `- Mobile account (Part 4): OCU_MOBILE_USER, OCU_MOBILE_PASSWORD`,
    )
  }
  return {
    authMode,
    urls: {
      library: env.LIBRARY_URL,
      web: env.WEB_URL,
      mobile: env.MOBILE_URL,
      autoExpertIntake: joinUrl(libraryApiBase(env.LIBRARY_URL), '/api/autoExpert/intake'),
      p5Dashboard: env.OCU_P5_DASHBOARD_URL,
    },
    primary: { user: env.OCU_USER, password: env.OCU_PASSWORD },
    mobile: { user: env.OCU_MOBILE_USER, password: env.OCU_MOBILE_PASSWORD },
    // optional: the BI Web project holding the run's objects (default project differs per env —
    // stg-env: Consolidated Education Project; tec labs: MicroStrategy Tutorial).
    webProject: env.OCU_WEB_PROJECT || 'Consolidated Education Project',
    flags: {
      CatchErrorDetect: catchErrorDetect,
    },
  }
}

export function redact(config) {
  return {
    ...config,
    primary: { ...config.primary, password: '***' },
    mobile: { ...config.mobile, password: '***' },
  }
}
