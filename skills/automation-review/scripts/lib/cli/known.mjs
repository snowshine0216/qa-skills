// `known` verbs (SPEC-review-run "Commands"): list, seed, activate, add --from-case,
// retire over the data-root registry. `add --from-case` also appends a known-promoted Outcome to
// outcomes.jsonl (T16; an invalid outcomes.jsonl stops it before the registry is written).
// Reads and writes happen here; every edit is a pure
// function of the registry (rules/knownEdit, rules/knownSeed) and every write is
// validated and atomic. An invalid registry file is never rewritten: every verb stops
// with exit 1. Returns the one-line result body; exit 0 ok, 1 usage / validation.
import { readFile, stat } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { API_VERSION } from '../../../../../lib/qa-review/index.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { appendOutcomes, readOutcomes } from '../outcomes/events.mjs'
import { readRegistryFile, writeRegistryFile } from '../io/registryIo.mjs'
import { expiredEntries, isExpired } from '../rules/known.mjs'
import { activateAnyFailure, activateEntry, activateFromCase, addEntries, entryFromCase, findDuplicate, retireEntry } from '../rules/knownEdit.mjs'
import { seedRegistry } from '../rules/knownSeed.mjs'
import { reviewDateIn } from '../runstate/runId.mjs'
import { readCaseFile } from './knownCase.mjs'
import { candidatesFor, latestRuns } from './knownCandidates.mjs'
import { KNOWN_USAGE, parseKnownArgs } from './knownArgs.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SEED_MAX_BYTES = 5 * 1024 * 1024
const NEXT_AFTER_SEED = 'Proposed entries never match. Pick a failing case from run.sh known list (candidates) and run ' +
  'run.sh known activate <id> --from-case <caseId>, or --any-failure; or set match.signature or match.messageMatches in the registry and run run.sh known activate <id>.'

const defaults = (deps) => ({
  env: process.env,
  now: () => new Date(),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  ...deps,
})

const failureOf = (m) => {
  if (m.anyFailure === true) return 'anyFailure'
  if (m.signature) return `signature ${m.signature}`
  return m.messageMatches ? `messageMatches /${m.messageMatches}/` : null
}

const tcOf = (m) => m.caseKeys ?? m.tcIds.map((tc) => `*:${m.job}:${tc}`)

const listed = (today) => (e) => ({
  id: e.id, status: e.status, reason: e.reason, ref: e.reason === 'jira' ? e.jira : e.id, tc: tcOf(e.match),
  failure: failureOf(e.match), reviewBy: e.reviewBy, expired: e.status === 'active' && isExpired(e, today), note: e.note,
})

const proposedLine = (e) => ({ id: e.id, reason: e.reason, jira: e.jira, caseKeys: e.match.caseKeys, note: e.note })

const write = async (ctx, registry, body) => {
  const written = await writeRegistryFile(ctx.dataRoot, registry)
  if (!written.ok) return { exitCode: 1, error: 'INVALID_REGISTRY', path: written.path, errors: written.errors }
  return { exitCode: 0, path: written.path, ...body }
}

// A proposed entry lists its candidate cases in the latest run of each profile.
const withCandidates = (runs, today) => async (e) => {
  const line = listed(today)(e)
  return e.status === 'proposed' ? { ...line, candidates: await candidatesFor(e, runs) } : line
}

const list = async (_, ctx) => {
  const runs = await latestRuns(ctx.dataRoot)
  return {
    exitCode: 0, command: 'known list', path: ctx.path, exists: ctx.exists,
    entries: await Promise.all(ctx.registry.entries.map(withCandidates(runs, ctx.today))),
    expired: expiredEntries(ctx.registry, ctx.today), latestRuns: runs.map((r) => r.runId),
  }
}

const readSeed = async (path) => {
  try {
    const info = await stat(path)
    if (info.size > SEED_MAX_BYTES) return { error: 'SEED_UNREADABLE', message: `${path} is larger than ${SEED_MAX_BYTES} bytes` }
    return { text: await readFile(path, 'utf8') }
  } catch (error) {
    return { error: 'SEED_UNREADABLE', message: `cannot read ${path} (${error.code ?? error.message})` }
  }
}

const parseSeed = (text) => {
  try {
    return { doc: JSON.parse(text) }
  } catch (error) {
    return { error: 'SEED_INVALID', message: `not valid JSON (${error.message})` }
  }
}

const seed = async ({ from }, ctx) => {
  const read = await readSeed(from)
  const parsed = read.error ? read : parseSeed(read.text)
  if (parsed.error) return { exitCode: 1, command: 'known seed', error: parsed.error, message: parsed.message }
  const out = seedRegistry(ctx.registry, parsed.doc, { today: ctx.today, source: basename(from) })
  if (!out.ok) return { exitCode: 1, command: 'known seed', error: 'SEED_INVALID', message: out.error }
  const body = { command: 'known seed', from, proposed: out.proposed.map(proposedLine), skipped: out.skipped, ignoredRows: out.ignoredRows, next: NEXT_AFTER_SEED }
  return out.proposed.length > 0 ? write(ctx, out.registry, body) : { exitCode: 0, path: ctx.path, ...body }
}

const transition = (command, edit) => async ({ id }, ctx) => {
  const out = edit(ctx.registry, id, ctx.today)
  if (!out.ok) return failed(command, out, id, ctx)
  const body = { command, id, status: out.entry.status, ...(out.unchanged ? { unchanged: true } : {}) }
  return out.unchanged ? { exitCode: 0, path: ctx.path, ...body } : write(ctx, out.registry, body)
}

const failed = (command, out, id, ctx) => {
  const message = out.error === 'NO_FAILURE_MATCHER' ? `${out.message} Registry: ${ctx.path}` : out.message
  return { exitCode: 1, command, error: out.error, id, message }
}

// activate <id> [--from-case <caseId> | --any-failure]
const activate = async ({ id, fromCase, anyFailure }, ctx) => {
  if (!fromCase && !anyFailure) return transition('known activate', activateEntry)({ id }, ctx)
  if (anyFailure) {
    const out = activateAnyFailure(ctx.registry, id, ctx.today)
    return out.ok ? write(ctx, out.registry, { command: 'known activate', id, status: 'active', anyFailure: true }) : failed('known activate', out, id, ctx)
  }
  const found = await readCaseFile(ctx.dataRoot, fromCase)
  if (!found.ok) return { exitCode: 1, command: 'known activate', error: found.error, id, message: found.message }
  const out = activateFromCase(ctx.registry, id, found.kase, ctx.today)
  if (!out.ok) return failed('known activate', out, id, ctx)
  return write(ctx, out.registry, { command: 'known activate', id, status: 'active', activatedFrom: fromCase, signature: out.entry.match.signature })
}

const add = async (args, ctx) => {
  const found = await readCaseFile(ctx.dataRoot, args.fromCase)
  if (!found.ok) return { exitCode: 1, command: 'known add', error: found.error, message: found.message }
  const opts = { reason: args.reason, jira: args.jira, reviewBy: args.reviewBy, note: args.note, today: ctx.today, addedBy: 'owner' }
  const drafted = entryFromCase(found.kase, opts)
  if (!drafted.ok) return { exitCode: 1, command: 'known add', error: 'INVALID_ENTRY', errors: drafted.errors }
  const duplicate = findDuplicate(ctx.registry, found.kase.caseKey, found.kase.signature)
  if (duplicate) return { exitCode: 1, command: 'known add', error: 'DUPLICATE', id: duplicate.id, message: `${duplicate.id} already matches this TC and signature` }
  const outcomes = await readOutcomes(ctx.dataRoot)
  if (!outcomes.ok) return { exitCode: 1, command: 'known add', error: 'INVALID_OUTCOMES', path: outcomes.path, errors: outcomes.errors }
  const { registry, added } = addEntries(ctx.registry, [drafted.draft])
  const written = await write(ctx, registry, { command: 'known add', id: added[0].id, entry: added[0] })
  return written.exitCode === 0 ? withPromotion(ctx, written, promotedEvent(found.kase, added[0], args, ctx.observedAt)) : written
}

/** Pure: the known-promoted Outcome for a registry entry added from a case. */
export const promotedEvent = (kase, entry, args, observedAt) => ({
  apiVersion: API_VERSION, kind: 'Outcome', caseKey: kase.caseKey, settles: kase.caseId, event: 'known-promoted',
  value: { ref: entry.id, reason: args.reason, ...(args.jira ? { jira: args.jira } : {}) }, observedAt, source: { kind: 'known-add', ref: entry.id },
})

const withPromotion = async (ctx, body, event) => {
  const appended = await appendOutcomes(ctx.dataRoot, [event])
  if (!appended.ok) return { ...body, warnings: [`outcomes.jsonl: known-promoted not recorded (${appended.errors[0]})`] }
  return { ...body, outcomes: { path: appended.path, appended: appended.appended } }
}

const HANDLERS = Object.freeze({
  list, seed, add, activate,
  retire: transition('known retire', retireEntry),
})

export const knownCommand = async (argv, deps = {}) => {
  const d = defaults(deps)
  const parsed = parseKnownArgs(argv)
  if (!parsed.ok) return { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: KNOWN_USAGE }
  const dataRoot = resolveMainRepoRoot({ cwd: HERE, env: d.env })
  const current = await readRegistryFile(dataRoot)
  if (!current.ok) return { exitCode: 1, command: `known ${parsed.verb}`, error: 'INVALID_REGISTRY', path: current.path, errors: current.errors }
  const ctx = {
    dataRoot, path: current.path, exists: current.exists, registry: current.loaded.registry, today: reviewDateIn(d.now(), d.timeZone),
    observedAt: d.now().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  }
  return HANDLERS[parsed.verb](parsed.args, ctx)
}
