import { compactEnvironmentErrors } from './compact-projections.mjs'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { commentFormat, credentialCommentErrors, visibleProse } from './format-adapter.mjs'

export const PASSWORD_PLACEHOLDERS = Object.freeze([
  '[REDACTED]',
  'REDACTED',
  'CHANGE_ME',
  'TBD',
  'unknown',
  'none',
  '***',
  '<password>',
  '[password]',
])

const ALLOWED_ENVS = Object.freeze(['inhouse', 'ticket-env'])
const ENV_LABELS = Object.freeze({
  inhouse: '**In-house:**',
  'ticket-env': '**Ticket env:**',
})
const ENV_DISPLAY = Object.freeze({
  inhouse: 'in-house',
  'ticket-env': 'ticket-env',
})

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function nonemptyString(value) {
  return typeof value === 'string' && value !== ''
}

function stripSurroundingBackticks(value) {
  return value.startsWith('`') && value.endsWith('`') && value.length >= 2
    ? value.slice(1, -1)
    : value
}

function remainderAfter(line, label) {
  const index = line.indexOf(label)
  if (index === -1) return null
  return stripSurroundingBackticks(line.slice(index + label.length).trim())
}

export function validateReproLogins(reproStatus) {
  const confirmed = reproStatus?.inhouseStatus === 'reproduced-confirmed'
  if (!isRecord(reproStatus) || !Object.hasOwn(reproStatus, 'logins')) {
    return confirmed
      ? { valid: false, errors: ['reproduced-confirmed requires a logins array'] }
      : { valid: true, errors: [] }
  }
  if (!Array.isArray(reproStatus.logins)) {
    return { valid: false, errors: ['logins must be an array'] }
  }
  const errors = [
    ...reproStatus.logins.flatMap((row, index) => loginRowErrors(row, index)),
    ...duplicateEnvErrors(reproStatus.logins),
    ...(confirmed && !reproStatus.logins.some((row) => row?.env === 'inhouse')
      ? ['reproduced-confirmed requires an inhouse login']
      : []),
  ]
  return { valid: errors.length === 0, errors }
}

function loginRowErrors(row, index) {
  const label = `logins[${index}]`
  if (!isRecord(row)) return [`${label} must be an object`]
  if (Object.keys(row).some((key) => /pass/i.test(key))) {
    return [`${label} must not include a password`]
  }
  return [
    ...(ALLOWED_ENVS.includes(row.env) ? [] : [`${label}.env must be inhouse or ticket-env`]),
    ...['url', 'project', 'user'].flatMap((field) => (
      nonemptyString(row[field]) ? [] : [`${label}.${field} must be a nonempty string`]
    )),
  ]
}

function duplicateEnvErrors(logins) {
  const envs = logins.map((row) => row?.env).filter((env) => ALLOWED_ENVS.includes(env))
  return new Set(envs).size === envs.length ? [] : ['each login env may appear at most once']
}

export function customerEnvWasUsed({ runRoot, publishFiles = [] } = {}) {
  if ((publishFiles ?? []).some(pathHasCustomerEnvSegment)) return true
  return runRoot != null && runRoot !== '' && customerEnvHasDirectUsedFile(runRoot)
}

function pathHasCustomerEnvSegment(filePath) {
  return String(filePath).split(/[\\/]/).includes('customer-env')
}

function customerEnvHasDirectUsedFile(runRoot) {
  const dir = join(String(runRoot), 'customer-env')
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return false
  return readdirSync(dir).some((name) => isUsedCustomerEnvFile(join(dir, name), name))
}

function isUsedCustomerEnvFile(fullPath, name) {
  if (name.startsWith('.')) return false
  const stats = statSync(fullPath)
  return stats.isFile() && stats.size > 0
}

export function assertEnvironmentLogins({ markdown, reproStatus, customerEnvUsed }) {
  const logins = Array.isArray(reproStatus?.logins) ? reproStatus.logins : []
  const errors = [
    ...credentialCommentErrors(markdown),
    ...(customerEnvUsed && !logins.some((row) => row?.env === 'ticket-env')
      ? ['customer-env files require a ticket-env login']
      : []),
    ...commentLoginErrors(markdown, logins),
  ]
  if (errors.length > 0) throw new Error(errors.join('\n'))
}

function commentLoginErrors(markdown, logins) {
  const view = commentFormat(markdown)
  const body = visibleProse(view.body('environment'))
  if (view.format === 'compact') return compactEnvironmentErrors(body, logins)
  const blocks = parseEnvBlocks(body)
  return [
    ...blockOrderErrors(blocks),
    ...extraTicketEnvErrors(blocks, logins),
    ...logins.flatMap((row) => loginBlockErrors(row, blocks[row.env])),
  ]
}

function parseEnvBlocks(body) {
  const lines = String(body).replace(/\r\n/g, '\n').split('\n')
  const starts = lines.flatMap((line, index) => {
    const env = envFromHeader(line)
    return env ? [{ env, index }] : []
  })
  return starts.reduce((blocks, start, order) => {
    if (blocks[start.env]) return blocks
    const next = starts[order + 1]
    const end = next ? next.index : lines.length
    return { ...blocks, [start.env]: { index: start.index, lines: lines.slice(start.index, end) } }
  }, {})
}

function envFromHeader(line) {
  const trimmed = line.trim()
  if (trimmed.startsWith(ENV_LABELS.inhouse)) return 'inhouse'
  if (trimmed.startsWith(ENV_LABELS['ticket-env'])) return 'ticket-env'
  return null
}

function blockOrderErrors(blocks) {
  if (!blocks.inhouse || !blocks['ticket-env']) return []
  return blocks.inhouse.index < blocks['ticket-env'].index
    ? []
    : ['In-house Environment block must appear before Ticket env']
}

function extraTicketEnvErrors(blocks, logins) {
  return blocks['ticket-env'] && !logins.some((row) => row?.env === 'ticket-env')
    ? ['ticket-env Environment block is present without a ticket-env login']
    : []
}

function loginBlockErrors(row, block) {
  if (!ALLOWED_ENVS.includes(row?.env)) return []
  const display = ENV_DISPLAY[row.env]
  if (!block) return [`${display} Environment block is missing`]
  return [
    ...fieldMatchError(display, 'url', row.url, remainderAfter(block.lines[0], ENV_LABELS[row.env])),
    ...fieldMatchError(display, 'Project', row.project, fieldRemainder(block.lines, 'Project:')),
    ...(fieldRemainder(block.lines, 'User:') == null ? []
      : fieldMatchError(display, 'User', row.user, fieldRemainder(block.lines, 'User:'))),
  ]
}

function fieldRemainder(lines, label) {
  const field = new RegExp(`^\\s*-?\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
  const line = lines.find((entry) => field.test(entry))
  return line == null ? null : remainderAfter(line, label)
}

function fieldMatchError(display, field, expected, actual) {
  if (actual == null) return [`${display} Environment block is missing ${field}`]
  return actual === expected ? [] : [`${display} Environment block ${field} does not match logins`]
}
