#!/usr/bin/env node
// coverageRepair.mjs — thin I/O CLI for the coverage-information firewall (design §5.4).
//
// This file only does atomic file reads/writes (write-temp-then-rename) and JSON (de)serialization.
// Every validation and state transition is delegated to the pure lib modules — this file contains
// no business logic of its own. Verbs: sanitize, open, score, abort.

import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

import { writeJsonAtomicSync } from '../../../../../lib/json-io.mjs'
import { sanitizeToTelemetry, validateTelemetry } from '../lib/coverageTelemetry.mjs'
import { buildRepairContext } from '../lib/coverageRepairContext.mjs'
import { appendRound, closeRound } from '../lib/coverageRoundLedger.mjs'

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function digestOfFile(path) {
  return sha256(readFileSync(path))
}

function readJSON(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

// Thin wrapper over the repo's shared atomic JSON writer (lib/json-io.mjs), which fsyncs the temp
// file before rename — the local reimplementation this replaced did not. Kept as a named export for
// existing/future callers. Concurrency note (review finding 5, out of scope here): this is a durable
// single-writer atomic write, not a compare-and-swap; coverage rounds are sequential/operator-driven
// per design §5.4, so two overlapping CLI invocations racing on the same ledger file is not guarded
// against here.
function writeJSONAtomic(path, value) {
  writeJsonAtomicSync(path, value)
}

function readLedgerOrInit(path, feature_id) {
  if (existsSync(path)) return readJSON(path)
  return { schema_version: 1, feature_id, max_rounds: 2, rounds: [] }
}

function parseFlags(argv) {
  const flags = {}
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, '')
    if (key) flags[key] = argv[i + 1]
  }
  return flags
}

function runSanitize(flags) {
  const perLeafDeterministicData = readJSON(flags.leaves)
  const spineDimensionIds = readJSON(flags['spine-ids'])
  const telemetry = sanitizeToTelemetry(perLeafDeterministicData, {
    spineDimensionIds,
    feature_id: flags['feature-id'],
    source_spine_sha256: flags['spine-sha256'],
    source_score_sha256: flags['score-sha256'],
  })
  const { valid, errors } = validateTelemetry(telemetry, { spineDimensionIds })
  if (!valid) throw new Error(`sanitized telemetry failed self-validation: ${errors.join('; ')}`)
  writeJSONAtomic(flags.out, telemetry)
  process.stdout.write(`${flags.out}\n`)
}

// Round-2 firewall boundary (design §5.4/§7): `validated: true` must be the RESULT of running the
// real content validator against the referenced file's bytes, never a caller-asserted literal. Fails
// closed — throws before any context/ledger file is written — on unreadable JSON, missing spine ids,
// or telemetry that does not match the exact allowlisted schema.
function validatedTelemetryRef(flags) {
  if (!flags.telemetry) return null
  if (!flags['spine-ids']) {
    throw new Error('--telemetry requires --spine-ids to validate telemetry content before opening the round')
  }
  const telemetry = readJSON(flags.telemetry)
  const spineDimensionIds = readJSON(flags['spine-ids'])
  const { valid, errors } = validateTelemetry(telemetry, { spineDimensionIds })
  if (!valid) {
    throw new Error(`telemetry at ${flags.telemetry} failed content validation; round not opened: ${errors.join('; ')}`)
  }
  return { path: flags.telemetry, validated: true }
}

function runOpen(flags) {
  const round = Number(flags.round)
  const telemetryRef = validatedTelemetryRef(flags)
  const allow = readJSON(flags.allow)
  const sources = readJSON(flags.sources)

  const ctx = buildRepairContext(
    { round, feature_id: flags['feature-id'], sources, spine: { path: flags.spine }, telemetry: telemetryRef },
    { digestOf: digestOfFile, allow },
  )
  writeJSONAtomic(flags['context-out'], ctx)

  const ledger = readLedgerOrInit(flags.ledger, flags['feature-id'])
  const row = {
    round,
    kind: round === 1 ? 'source-expansion' : 'telemetry-repair',
    status: 'open',
    context_path: flags['context-out'],
    context_sha256: digestOfFile(flags['context-out']),
    telemetry_path: ctx.telemetry ? ctx.telemetry.path : null,
    telemetry_sha256: ctx.telemetry ? ctx.telemetry.sha256 : null,
    started_at: flags['started-at'] ?? new Date().toISOString(),
    finished_at: null,
    score_bundle_path: null,
    score_bundle_sha256: null,
  }
  writeJSONAtomic(flags.ledger, appendRound(ledger, row))
  process.stdout.write(`${flags.ledger}\n`)
}

function closeWithStatus(flags, status, extra) {
  const ledger = readJSON(flags.ledger)
  const nextLedger = closeRound(ledger, Number(flags.round), {
    status,
    finished_at: flags['finished-at'] ?? new Date().toISOString(),
    context_sha256: flags['context-sha256'],
    ...extra,
  })
  writeJSONAtomic(flags.ledger, nextLedger)
  process.stdout.write(`${flags.ledger}\n`)
}

function runScore(flags) {
  closeWithStatus(flags, 'scored', {
    score_bundle_path: flags['score-bundle'],
    score_bundle_sha256: digestOfFile(flags['score-bundle']),
  })
}

function runAbort(flags) {
  closeWithStatus(flags, 'aborted', { score_bundle_path: null, score_bundle_sha256: null })
}

const VERBS = { sanitize: runSanitize, open: runOpen, score: runScore, abort: runAbort }

function main(argv) {
  const [verb, ...rest] = argv
  const run = VERBS[verb]
  if (!run) {
    process.stderr.write(`unknown verb: ${verb}. Expected one of ${Object.keys(VERBS).join(', ')}\n`)
    process.exitCode = 1
    return
  }
  run(parseFlags(rest))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2))
  } catch (err) {
    process.stderr.write(`${err.message}\n`)
    process.exitCode = 1
  }
}

export { main, parseFlags, writeJSONAtomic, digestOfFile, sha256 }
