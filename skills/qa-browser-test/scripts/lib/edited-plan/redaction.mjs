import { redactText as redactFindingText } from '../execution-findings/redaction.mjs'
import { screenshotName } from './screenshotReferences.mjs'

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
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
    .replace(/\bpassword\s*(?:is|=|:)?\s*[^\s,.;)]*\d[^\s,.;)]*/gi, 'password [REDACTED; load from credentials file]'), secrets)
}

export function redactUnit(unit, secrets = []) {
  return {
    ...unit,
    title: redactText(unit.title ?? '', secrets),
    exclusionReason: unit.exclusionReason == null ? unit.exclusionReason : redactText(unit.exclusionReason, secrets),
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

// Called only after result admission has checked identity, enums and authored rows.
export function redactResult(result, unit, secrets = [], screenshotPrefix) {
  const sanitized = redactJson(result, secrets)
  return { ...sanitized, scenario_id: unit.id, execution_mode: 'edited_plan', status: result.status,
    verification: sanitized.verification.map((row, index) => ({ ...row,
      step: unit.checks[index], status: result.verification[index].status,
      ...(Array.isArray(row.screenshots) ? { screenshots: result.verification[index].screenshots.map((ref) =>
        `${screenshotPrefix}${redactText(screenshotName(ref, screenshotPrefix), secrets)}`) } : {}),
    })) }
}

export function redactLedger(ledger, secrets = []) {
  return { ...ledger, shards: Object.fromEntries(Object.entries(ledger.shards).map(([key, shard]) => [key,
    { ...shard, units: shard.units.map((unit) => ({ ...unit,
      title: redactText(unit.title ?? '', secrets),
      ...(unit.exclusion_reason == null ? {} : { exclusion_reason: redactText(unit.exclusion_reason, secrets) }),
    })) },
  ])) }
}
