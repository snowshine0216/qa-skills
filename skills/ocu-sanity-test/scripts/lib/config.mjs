export const REQUIRED = {
  urls: ['LIBRARY_URL', 'WEB_URL', 'MOBILE_URL'],
  primary: ['OCU_USER', 'OCU_PASSWORD'],
  mobile: ['OCU_MOBILE_USER', 'OCU_MOBILE_PASSWORD'],
}

export function validateConfig(env) {
  const all = [...REQUIRED.urls, ...REQUIRED.primary, ...REQUIRED.mobile]
  const missing = all.filter((k) => !env[k])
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
    urls: { library: env.LIBRARY_URL, web: env.WEB_URL, mobile: env.MOBILE_URL },
    primary: { user: env.OCU_USER, password: env.OCU_PASSWORD },
    mobile: { user: env.OCU_MOBILE_USER, password: env.OCU_MOBILE_PASSWORD },
    // optional: the BI Web project holding the run's objects (default project differs per env —
    // stg-env: Consolidated Education Project; tec labs: MicroStrategy Tutorial).
    webProject: env.OCU_WEB_PROJECT || 'Consolidated Education Project',
  }
}

export function redact(config) {
  return {
    ...config,
    primary: { ...config.primary, password: '***' },
    mobile: { ...config.mobile, password: '***' },
  }
}
