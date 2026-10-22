import { loadDotenv, mergeConfig, resolveMainWorktreeRoot } from '../../../../../lib/env.mjs'

const secretKey = (key) => /password|passwd|secret|token|authorization|api.?key|credential|webhook|cookie|session|^sid$|^auth$|^code$|^key$|(?:^|_)pass$/i.test(key)
export function runtimeSecrets({ env = process.env, runDir = process.cwd() } = {}) {
  return Object.entries(mergeConfig(env, loadDotenv('.env', { root: resolveMainWorktreeRoot({ cwd: runDir, env }) }))).filter(([key, value]) =>
    secretKey(key) && typeof value === 'string' && value.length > 0).map(([, value]) => value)
}
function decodeKey(value) {
  try { return decodeURIComponent(value) } catch { return value }
}
export function redactText(value, secrets = []) {
  const redacted = value.replace(/(https?:\/\/)[^\s/@]+(?::[^\s/@]*)?@/gi, '$1[REDACTED]@')
    .replace(/(https?:\/\/[^\s?#]+?\/(?:session|token|secret|api-key|password)\/)[^/\s?#]+/gi, '$1[REDACTED]')
    .replace(/([?&#])([^=&#\s]+)=([^&#\s]*)/g, (match, prefix, key) =>
      secretKey(decodeKey(key)) ? `${prefix}${key}=[REDACTED]` : match)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9+/=_~.\-]+/gi, '$1 [REDACTED]')
    .replace(/\b(password|passwd|secret|token|api[_-]?key|cookie)\s*[:=]\s*[^\s,;&#]+/gi, '$1=[REDACTED]')
  const values = [...new Set(secrets.filter((item) => typeof item === 'string' && item.length > 0))]
    .flatMap((item) => [item, encodeURIComponent(item)]).sort((a, b) => b.length - a.length)
  return values.reduce((text, secret) => text.split(secret).join('[REDACTED]'), redacted)
}
export function redactValue(value, secrets = []) {
  if (typeof value === 'string') return redactText(value, secrets)
  if (Array.isArray(value)) return value.map((item) => redactValue(item, secrets))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    secretKey(key) && typeof item === 'string' ? '[REDACTED]' : redactValue(item, secrets)]))
}
