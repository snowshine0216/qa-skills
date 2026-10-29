import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { appendDurableJsonl } from '../../../../../tools/knowledge-dashboard/lib/durableJsonl.mjs'
import { EvaluationPromotionApplyError } from './evaluationPromotionApplyIo.mjs'
import {
  evaluationPromotionApplyIdentity,
  evaluationPromotionApplyRoots,
} from './evaluationPromotionApplyClaim.mjs'
import { ensureRealDirectory, syncDirectory } from './evaluationPromotionApplyFile.mjs'

const PHASES = Object.freeze(['prepared', 'worktree-written', 'complete'])
const EVENT_KEYS = Object.freeze([
  'schema_version', 'event_id', 'phase', 'attempt_id', 'promotion_id', 'promotion_digest',
  'canonical_target_root', 'branch', 'target_file', 'before_file_digest',
  'intended_after_file_digest', 'resulting_definition_digest', 'observed_after_file_digest',
  'created_at', 'previous_hash', 'event_hash',
])
const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const hash = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const exactKeys = value => value && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).toSorted()) === JSON.stringify([...EVENT_KEYS].toSorted())
const nonEmpty = value => typeof value === 'string' && value.trim().length > 0
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(value)
const digest = value => /^sha256:[a-f0-9]{64}$/.test(value)
const canonicalAbsolutePath = value => typeof value === 'string' && isAbsolute(value) && resolve(value) === value
const confinedPath = (root, target) => {
  const candidate = relative(root, target)
  return candidate.length > 0 && !isAbsolute(candidate)
    && candidate !== '..' && !candidate.startsWith(`..${sep}`)
}
const timestamp = value => typeof value === 'string' && !Number.isNaN(Date.parse(value))
  && new Date(value).toISOString() === value
const validDigests = event => [
  event.promotion_digest, event.before_file_digest,
  event.intended_after_file_digest, event.resulting_definition_digest,
].every(digest)
const failure = (message, details = {}) => {
  throw new EvaluationPromotionApplyError('APPLY_PERSISTENCE_FAILED', message, details, true)
}

const eventMatches = (event, prepared, identity) => event.attempt_id === identity.attempt_id
  && event.promotion_id === prepared.promotion_id && event.promotion_digest === prepared.promotion_digest
  && event.canonical_target_root === prepared.canonical_target_root && event.branch === prepared.branch
  && event.target_file === prepared.target_file
  && event.intended_after_file_digest === prepared.resulting_digest
  && event.resulting_definition_digest === prepared.resulting_definition_digest

const validateEvents = (events, prepared, identity) => {
  events.forEach((event, index) => {
    if (!exactKeys(event) || event.schema_version !== 1 || event.phase !== PHASES[index]
      || event.event_id !== `${identity.attempt_id}:${event.phase}` || !eventMatches(event, prepared, identity)
      || event.observed_after_file_digest !== (index === 0 ? null : prepared.resulting_digest)
      || event.previous_hash !== (index === 0 ? null : events[index - 1].event_hash)
      || event.before_file_digest !== events[0].before_file_digest
      || !safeId(event.promotion_id) || !validDigests(event)
      || !canonicalAbsolutePath(event.canonical_target_root) || !canonicalAbsolutePath(event.target_file)
      || !confinedPath(event.canonical_target_root, event.target_file)
      || !nonEmpty(event.branch) || !timestamp(event.created_at)) {
      failure('Evaluation promotion attempt journal identity or order is invalid', { attempt_id: identity.attempt_id })
    }
    const { event_hash: observed, ...payload } = event
    if (observed !== hash(payload)) failure('Evaluation promotion attempt journal hash chain is invalid', {
      attempt_id: identity.attempt_id, phase: event.phase,
    })
  })
  return Object.freeze(events.map(event => Object.freeze(event)))
}

const readJournal = async (path, root, prepared, identity) => {
  try {
    const entry = await lstat(path)
    if (entry.isSymbolicLink() || !entry.isFile() || await realpath(path) !== resolve(path)) {
      failure('Evaluation promotion attempt journal is redirected or unsafe')
    }
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    let text
    try { text = await handle.readFile('utf8') } finally { await handle.close() }
    if (text && !text.endsWith('\n')) failure('Evaluation promotion attempt journal has a torn tail')
    const events = text ? text.slice(0, -1).split('\n').map((line, index) => {
      try { return JSON.parse(line) } catch { return failure(`Evaluation promotion attempt record ${index} is invalid JSON`) }
    }) : []
    return validateEvents(events, prepared, identity)
  } catch (error) {
    if (error.code === 'ENOENT') return Object.freeze([])
    if (error instanceof EvaluationPromotionApplyError) throw error
    failure('Unable to read evaluation promotion attempt journal', { reason: error.message, root })
  }
}

const readFirstRecord = async path => {
  try {
    const entry = await lstat(path)
    if (entry.isSymbolicLink() || !entry.isFile() || await realpath(path) !== resolve(path)) {
      failure('Evaluation promotion attempt journal is redirected or unsafe')
    }
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    let text
    try { text = await handle.readFile('utf8') } finally { await handle.close() }
    if (!text.endsWith('\n') || !text.split('\n')[0]) failure('Evaluation promotion attempt journal is empty or torn')
    try { return JSON.parse(text.split('\n')[0]) } catch { return failure('Evaluation promotion attempt first record is invalid JSON') }
  } catch (error) {
    if (error instanceof EvaluationPromotionApplyError) throw error
    failure('Unable to inspect evaluation promotion attempt journal', { reason: error.message })
  }
}

const eventFor = ({ phase, previous, prepared, identity, beforeFileDigest, now }) => {
  const payload = {
    schema_version: 1, event_id: `${identity.attempt_id}:${phase}`, phase,
    attempt_id: identity.attempt_id, promotion_id: prepared.promotion_id,
    promotion_digest: prepared.promotion_digest, canonical_target_root: prepared.canonical_target_root,
    branch: prepared.branch, target_file: prepared.target_file, before_file_digest: beforeFileDigest,
    intended_after_file_digest: prepared.resulting_digest,
    resulting_definition_digest: prepared.resulting_definition_digest,
    observed_after_file_digest: phase === 'prepared' ? null : prepared.resulting_digest,
    created_at: now(), previous_hash: previous?.event_hash ?? null,
  }
  return Object.freeze({ ...payload, event_hash: hash(payload) })
}

export const createEvaluationPromotionApplyAttempt = async ({ stateRoot, prepared }, {
  now = () => new Date().toISOString(),
} = {}) => {
  const roots = evaluationPromotionApplyRoots(stateRoot)
  await ensureRealDirectory(roots.attempts)
  const identity = evaluationPromotionApplyIdentity(prepared)
  const path = join(roots.attempts, `${identity.key}.jsonl`)
  const read = () => readJournal(path, roots.attempts, prepared, identity)
  const append = async (phase, lease) => {
    const events = await read()
    const existing = events.find(event => event.phase === phase)
    if (existing) return events
    if (PHASES[events.length] !== phase) failure('Evaluation promotion attempt phase is reordered', { phase })
    await lease.assertOwned()
    const event = eventFor({
      phase, previous: events.at(-1), prepared, identity,
      beforeFileDigest: events[0]?.before_file_digest ?? prepared.original_digest, now,
    })
    await appendDurableJsonl(path, event, { assertFence: lease.assertOwned, afterFsync: lease.assertOwned })
    await syncDirectory(roots.attempts)
    return Object.freeze([...events, event])
  }
  return Object.freeze({ roots, identity, path, read, append })
}

export const readEvaluationPromotionApplyAttemptEntries = async stateRoot => {
  const roots = evaluationPromotionApplyRoots(stateRoot)
  let names
  try {
    const entry = await lstat(roots.attempts)
    if (entry.isSymbolicLink() || !entry.isDirectory() || await realpath(roots.attempts) !== resolve(roots.attempts)) {
      failure('Evaluation promotion attempt root is redirected or unsafe')
    }
    names = (await readdir(roots.attempts)).filter(name => name.endsWith('.jsonl')).toSorted()
  } catch (error) {
    if (error.code === 'ENOENT') return Object.freeze([])
    if (error instanceof EvaluationPromotionApplyError) throw error
    failure('Unable to list evaluation promotion attempt journals', { reason: error.message })
  }
  return Promise.all(names.map(async name => {
    const first = await readFirstRecord(join(roots.attempts, name))
    const prepared = {
      promotion_id: first.promotion_id, promotion_digest: first.promotion_digest,
      canonical_target_root: first.canonical_target_root, branch: first.branch, target_file: first.target_file,
      base_digest: first.before_file_digest, resulting_digest: first.intended_after_file_digest,
      resulting_definition_digest: first.resulting_definition_digest,
    }
    const identity = evaluationPromotionApplyIdentity(prepared)
    if (name !== `${identity.key}.jsonl`) failure('Evaluation promotion attempt filename is redirected')
    return Object.freeze({ source_id: identity.attempt_id, records: await readJournal(
      join(roots.attempts, name), roots.attempts, prepared, identity,
    ) })
  }))
}
