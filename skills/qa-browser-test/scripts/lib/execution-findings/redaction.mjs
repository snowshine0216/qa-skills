import { loadDotenv, mergeConfig, resolveMainWorktreeRoot } from '../../../../../lib/env.mjs'

const secretKey = (key) => /password|passwd|secret|token|authorization|api.?key|credential|webhook|cookie|session|^sid$|^auth$|^code$|^key$|(?:^|_)pass$/i.test(key)
export function credentialValues(config) {
  return Object.entries(config ?? {}).filter(([key, value]) =>
    secretKey(key) && typeof value === 'string' && value.length > 0).map(([, value]) => value)
}
export function runtimeSecrets({ env = process.env, runDir = process.cwd() } = {}) {
  return credentialValues(mergeConfig(env, loadDotenv('.env', { root: resolveMainWorktreeRoot({ cwd: runDir, env }) })))
}
function decodeKey(value) {
  try { return decodeURIComponent(value) } catch { return value }
}
function escapePattern(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
function encodedPattern(value) {
  return value.split(/(%[0-9a-f]{2})/i).map((part) => /^%[0-9a-f]{2}$/i.test(part)
    ? part.replace(/[a-f]/gi, (letter) => `[${letter.toLowerCase()}${letter.toUpperCase()}]`)
    : escapePattern(part)).join('')
}
function characterPattern(character, form) {
  const encoded = [...new TextEncoder().encode(character)]
    .map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('')
  return `(?:${escapePattern(character)}|${encodedPattern(encoded)}${form && character === ' ' ? '|\\+' : ''})`
}
function scrubKnown(value, secrets, form = false) {
  return [...secrets].sort((a, b) => b.length - a.length).reduce((text, secret) => {
    const pattern = [...secret].map((character) => characterPattern(character, form)).join('')
    return text.replace(new RegExp(pattern, 'g'), '[REDACTED]')
  }, value)
}
export function redactText(value, secrets = []) {
  const redacted = value.replace(/(https?:\/\/)[^\s/@]+(?::[^\s/@]*)?@/gi, '$1[REDACTED]@')
    .replace(/(https?:\/\/[^\s?#]+?\/(?:session|token|secret|api-key|password)\/)[^/\s?#]+/gi, '$1[REDACTED]')
    .replace(/([?&#])([^=&#\s]+)=([^&#\s]*)/g, (match, prefix, key) =>
      secretKey(decodeKey(key)) ? `${prefix}${key}=[REDACTED]` : match)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9+/=_~.\-]+/gi, '$1 [REDACTED]')
    .replace(/\b(password|passwd|secret|token|api[_-]?key|cookie)\s*[:=]\s*[^\s,;&#]+/gi, '$1=[REDACTED]')
  const values = [...new Set(secrets.filter((item) => typeof item === 'string' && item.length > 0))]
  return scrubKnown(redacted, values).replace(/([?&#][^=&#\s]+=)([^&#\s]*)/g,
    (_, prefix, text) => `${prefix}${scrubKnown(text, values, true)}`)
}
export function redactValue(value, secrets = []) {
  if (typeof value === 'string') return redactText(value, secrets)
  if (Array.isArray(value)) return value.map((item) => redactValue(item, secrets))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    secretKey(key) && typeof item === 'string' ? '[REDACTED]' : redactValue(item, secrets)]))
}
