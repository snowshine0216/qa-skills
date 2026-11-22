// `corrections add|list|export|import` — thin I/O wrapper over correctionsFile + corrections.
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { exportDocument, parseExport, validateCorrection } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { cleanFreeText } from '../../../../../lib/scorecard-ledger/freeText.mjs'
import { appendCorrection, importCorrections, readCorrections } from '../../../../../lib/scorecard-ledger/correctionsFile.mjs'

const usage = (message) => ({ exitCode: 1, error: 'USAGE', message })

// `field=value`; value is JSON when it parses (arrays, booleans, numbers), else a plain string.
export const parseSet = (text) => {
  const at = text.indexOf('=')
  if (at <= 0) return null
  const raw = text.slice(at + 1)
  const value = (() => { try { return JSON.parse(raw) } catch { return raw } })()
  return { field: text.slice(0, at), to: value }
}

const add = (paths, args, now) => {
  const { values } = parseArgs({ args, options: { row: { type: 'string' }, set: { type: 'string' }, reason: { type: 'string' }, actor: { type: 'string', default: 'owner' }, from: { type: 'string' } } })
  const set = values.set ? parseSet(values.set) : null
  if (!values.row || !set) return usage('corrections add --row <rowId> --set <field>=<value> --reason "<text>"')
  const correction = { id: `c-${randomUUID()}`, rowId: values.row, field: set.field, from: values.from ?? null, to: set.to, reason: cleanFreeText(values.reason ?? ''), actor: values.actor, at: now() }
  const check = validateCorrection(correction)
  if (!check.ok) return { exitCode: 1, error: 'INVALID_CORRECTION', errors: check.errors }
  appendCorrection(paths.corrections, correction)
  return { exitCode: 0, correction }
}

const list = (paths) => ({ exitCode: 0, ...readCorrections(paths.corrections) })

const exportTo = (paths, args) => {
  const { values } = parseArgs({ args, options: { out: { type: 'string' } } })
  if (!values.out) return usage('corrections export --out <file.json>')
  const { corrections } = readCorrections(paths.corrections)
  writeFileSync(values.out, exportDocument(corrections), 'utf8')
  return { exitCode: 0, exported: corrections.length, out: values.out }
}

const importFrom = (paths, args) => {
  const { values } = parseArgs({ args, options: { in: { type: 'string' } } })
  if (!values.in) return usage('corrections import --in <file.json>')
  const { corrections, invalid } = parseExport(readFileSync(values.in, 'utf8'))
  return { exitCode: invalid.length ? 1 : 0, ...importCorrections(paths.corrections, corrections), invalid }
}

const SUBCOMMANDS = { add, list, export: exportTo, import: importFrom }

export const correctionsCommand = (paths, argv, now = () => new Date().toISOString()) => {
  const [sub, ...rest] = argv
  const handler = SUBCOMMANDS[sub]
  if (!handler) return usage(`corrections <${Object.keys(SUBCOMMANDS).join('|')}>`)
  try {
    return handler(paths, rest, now)
  } catch (error) {
    return { exitCode: 1, error: 'CORRECTIONS_FAILED', message: error.message }
  }
}
