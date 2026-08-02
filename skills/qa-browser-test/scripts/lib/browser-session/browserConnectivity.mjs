import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { buildPlaywrightConfig, decideBrowserRoute } from './browserLaunchConfig.mjs'

const PROXY_ENV = new Set(['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy'])
const directEnv = (env) => Object.fromEntries(Object.entries(env ?? {}).filter(([key]) => !PROXY_ENV.has(key)))
const digest = (value) => createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex')

export function sanitizedProxy(value) {
  if (!value) return null
  const parsed = new URL(value)
  if (parsed.username || parsed.password) throw new Error('credentialed browser proxy URLs are not supported because the run-local config must not persist secrets')
  return parsed.toString().replace(/\/$/, '')
}

export function classifyCurlProbe(result) {
  const [httpCode = '000', effectiveUrl = ''] = String(result?.stdout ?? '').trim().split('|')
  const numericCode = Number(httpCode)
  const transportReached = result?.status === 0
    && Number.isInteger(numericCode) && numericCode >= 100 && numericCode <= 599
    && Boolean(effectiveUrl)
  const usableHttp = numericCode >= 200 && numericCode < 500 && numericCode !== 407
  const ok = transportReached && usableHttp
  return {
    ok,
    transport_reached: transportReached,
    exit_code: result?.status ?? 1,
    http_code: httpCode,
    reached_origin: transportReached ? new URL(effectiveUrl).origin : null,
    error: ok ? null : (String(result?.stderr ?? '').trim().slice(0, 500) || `Library responded with unusable HTTP ${httpCode}`),
  }
}

export function curlProbe(url, { proxy = null, env = process.env } = {}) {
  const args = [
    '--silent', '--show-error', '--insecure', '--connect-timeout', '8', '--max-time', '15',
    '--output', '/dev/null', '--write-out', '%{http_code}|%{url_effective}',
    ...(proxy ? ['--proxy', proxy] : ['--noproxy', '*']),
    url,
  ]
  const result = spawnSync('curl', args, { encoding: 'utf8', env: directEnv(env) })
  return classifyCurlProbe(result)
}

export async function prepareBrowserConnectivity({ runDir, appUrl, configuredProxy, probe = curlProbe } = {}) {
  const proxy = sanitizedProxy(configuredProxy)
  const direct = await probe(appUrl, { proxy: null })
  const throughProxy = !direct.ok && direct.transport_reached !== true && proxy
    ? await probe(appUrl, { proxy })
    : null
  const decision = decideBrowserRoute({ direct, proxy: throughProxy, configuredProxy: proxy })
  const contextDir = join(runDir, 'context')
  const configPath = join(contextDir, 'playwright.config.json')
  const evidencePath = join(contextDir, 'browser_preflight.json')
  const config = buildPlaywrightConfig({ usedProxy: decision.used_proxy })
  await mkdir(contextDir, { recursive: true })
  await writeJsonAtomic(configPath, config)
  const evidence = {
    schema_version: 1,
    checked_at: new Date().toISOString(),
    requested_origin: new URL(appUrl).origin,
    configured_proxy: proxy,
    used_proxy: decision.used_proxy,
    mode: decision.mode,
    status: decision.status,
    direct_probe: direct,
    proxy_probe: throughProxy,
    config_path: configPath,
    config_sha256: digest(config),
    reached_origin: direct.reached_origin ?? throughProxy?.reached_origin ?? null,
    error: decision.status === 'blocked'
      ? decision.mode === 'direct-app-error'
        ? `Library host was reachable directly but returned unusable HTTP ${direct.http_code}`
        : 'Library host was unreachable directly and through the configured proxy'
      : null,
  }
  await writeJsonAtomic(evidencePath, evidence)
  if (decision.status === 'blocked') {
    const error = new Error(evidence.error)
    error.code = decision.mode === 'direct-app-error' ? 'BROWSER_APP_UNHEALTHY' : 'BROWSER_HOST_UNREACHABLE'
    throw error
  }
  return evidence
}
