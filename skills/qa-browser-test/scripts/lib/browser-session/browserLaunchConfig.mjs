export function decideBrowserRoute({ direct, proxy, configuredProxy } = {}) {
  if (direct?.ok === true) return { status: 'ready', mode: 'direct', used_proxy: null }
  if (direct?.transport_reached === true) return { status: 'blocked', mode: 'direct-app-error', used_proxy: null }
  if (configuredProxy && proxy?.ok === true) return { status: 'ready', mode: 'proxy', used_proxy: configuredProxy }
  return { status: 'blocked', mode: 'unreachable', used_proxy: null }
}

export function buildPlaywrightConfig({ usedProxy } = {}) {
  return {
    browser: {
      contextOptions: {
        ignoreHTTPSErrors: true,
        viewport: { width: 1680, height: 1050 },
      },
      launchOptions: {
        channel: 'chrome',
        ...(usedProxy ? { proxy: { server: usedProxy } } : {}),
        args: ['--ignore-certificate-errors'],
      },
    },
  }
}

export function openArgsWithConfig({ session, configPath, headed = false }) {
  return [`-s=${session}`, `--config=${configPath}`, 'open', ...(headed ? ['--headed'] : [])]
}
