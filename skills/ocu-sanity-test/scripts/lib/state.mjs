const pad = (n) => String(n).padStart(2, '0')

export function createRunState(now) {
  const y = now.getFullYear()
  const mo = pad(now.getMonth() + 1)
  const d = pad(now.getDate())
  const h = pad(now.getHours())
  const mi = pad(now.getMinutes())
  const runId = `ocu_${y}${mo}${d}_${h}${mi}`
  const suffix = `_${mo}${d}_${h}${mi}`
  return {
    runId,
    suffix,
    names: {
      D01: `D01_Lizhu${suffix}`,
      R01: `R01_Lizhu${suffix}`,
      BM02: `BM02${suffix}`,
    },
  }
}

export function withConfigVars(state, config) {
  return {
    ...state,
    names: {
      ...state.names,
      LIBRARY_URL: config.urls.library,
      WEB_URL: config.urls.web,
      MOBILE_URL: config.urls.mobile,
      LOGIN_USER: config.primary.user,
      LOGIN_PASS: config.primary.password,
      MOBILE_LOGIN_USER: config.mobile.user,
      MOBILE_LOGIN_PASS: config.mobile.password,
      WEB_PROJECT: config.webProject,
      P5_DASHBOARD_URL: config.urls.p5Dashboard ?? '',
    },
  }
}

export function resolveVars(value, state) {
  if (typeof value !== 'string') return value
  return value.replace(/\$(\w+)/g, (m, key) => state.names[key] ?? m)
}
