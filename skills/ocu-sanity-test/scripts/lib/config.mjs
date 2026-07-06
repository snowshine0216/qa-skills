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

export function validateConfig(env) {
  const catchErrorDetect = boolFlag(env.CatchErrorDetect || env.CATCH_ERROR_DETECT)
  const all = [...REQUIRED.urls, ...REQUIRED.primary, ...REQUIRED.mobile]
  const missing = all.filter((k) => !env[k])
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
