import { redactText as redactFindingText } from '../execution-findings/redaction.mjs'

const SECRET_KEY = /(pass|password|token|secret|credential)/i

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function credentialValues(config) {
  return Object.entries(config ?? {})
    .filter(([key, value]) => SECRET_KEY.test(key) && typeof value === 'string' && value.length > 0)
    .map(([, value]) => value)
}

export function redactText(text, secrets = []) {
  const ordered = [...new Set(secrets)].filter((value) => typeof value === 'string' && value.length > 0)
    .sort((a, b) => b.length - a.length)
  const secretsRemoved = ordered.reduce((value, secret) => (
    value.replace(new RegExp(secret.length < 3
      ? `(?<![A-Za-z0-9])${escapeRegExp(secret)}(?![A-Za-z0-9])`
      : escapeRegExp(secret), 'g'), '[REDACTED_CREDENTIAL]')
  ), String(text))
  return redactFindingText(secretsRemoved
    .replace(/\bpassword\s*(?:is|=|:)?\s*[^\s,.;)]*\d[^\s,.;)]*/gi, 'password [REDACTED; load from credentials file]'))
}

export function redactUnit(unit, secrets = []) {
  return {
    ...unit,
    body: redactText(unit.body, secrets),
    setup: redactText(unit.setup, secrets),
    checks: unit.checks.map((check) => redactText(check, secrets)),
    notes: redactText(unit.notes, secrets),
  }
}

export function redactJson(value, secrets = []) {
  if (typeof value === 'string') return redactText(value, secrets)
  if (Array.isArray(value)) return value.map((item) => redactJson(item, secrets))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redactJson(item, secrets)]))
}
