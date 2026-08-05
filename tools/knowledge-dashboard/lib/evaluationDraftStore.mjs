import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { link, mkdir, open, readFile, readdir, unlink } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import {
  assertDraftTransition,
  createDraftRevision,
  describeDraftRecord,
  draftSeriesId,
  latestDraftInSeries,
  normalizeDraftSaveInput,
} from './evaluationDraftModel.mjs'
import { validateDraftGraph, validatePersistedDraftRecord } from './evaluationDraftPersistence.mjs'
import { EvaluationError } from './evaluationErrors.mjs'
import { createProcessMutex } from './processMutex.mjs'

const exists = async path => {
  try { await readFile(path); return true } catch (error) { if (error.code === 'ENOENT') return false; throw error }
}

const persistenceError = (action, error) => error instanceof EvaluationError
  ? error
  : new EvaluationError('EVALUATION_PERSISTENCE_FAILED', `Unable to ${action} evaluation draft`, {
      statusCode: 500, details: { reason: error instanceof Error ? error.message : String(error) },
    })

const syncDirectory = async root => {
  const directory = await open(root, 'r')
  try { await directory.sync() } finally { await directory.close() }
}

const removeIfPresent = async path => {
  try { await unlink(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
}

const writeExclusive = async (root, name, value) => {
  await mkdir(root, { recursive: true })
  const path = join(root, name)
  const temporaryPath = join(root, `.${name}.${randomUUID()}.tmp`)
  try {
    const handle = await open(temporaryPath, 'wx', 0o600)
    try {
      await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await link(temporaryPath, path)
    await syncDirectory(root)
  } finally {
    await removeIfPresent(temporaryPath)
    await syncDirectory(root)
  }
}

const confinedPath = (root, name) => {
  const path = resolve(root, name)
  const offset = relative(resolve(root), path)
  if (!offset || offset.startsWith('..') || isAbsolute(offset)) throw new Error('Evaluation draft path escapes its state root')
  return path
}

const readRegularFile = async (root, entry) => {
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error(`Evaluation draft ${entry.name} is not a regular file`)
  const handle = await open(confinedPath(root, entry.name), constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    if (!(await handle.stat()).isFile()) throw new Error(`Evaluation draft ${entry.name} changed file type`)
    return await handle.readFile('utf8')
  } finally {
    await handle.close()
  }
}

const readRecords = async root => {
  try {
    const entries = (await readdir(root, { withFileTypes: true }))
      .filter(entry => entry.name.endsWith('.json')).toSorted((left, right) => left.name.localeCompare(right.name))
    return await Promise.all(entries.map(async (entry) => {
      const record = JSON.parse(await readRegularFile(root, entry))
      return validatePersistedDraftRecord(record, entry.name.slice(0, -'.json'.length))
    }))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw persistenceError('read', error)
  }
}

const withLatest = records => {
  const seriesIds = [...new Set(records.map(record => record.series_id))]
  const latestIds = new Set(seriesIds.map(seriesId => latestDraftInSeries(records, seriesId)?.draft_id).filter(Boolean))
  return records
    .toSorted((left, right) => `${left.created_at ?? ''}\u0000${left.draft_id}`.localeCompare(`${right.created_at ?? ''}\u0000${right.draft_id}`))
    .map(record => Object.freeze({ ...record, is_latest: latestIds.has(record.draft_id) }))
}

const unknownDraft = draftId => new EvaluationError('EVALUATION_CASE_NOT_FOUND', `Unknown evaluation draft "${draftId}"`, {
  statusCode: 404, details: { draft_id: draftId },
})

const catalogCases = async catalog => (await catalog.list()).cases
const claimName = seriesId => `evaluation-series-${createHash('sha256').update(seriesId).digest('hex')}`
const safeDraftId = (value) => {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/.test(value)) {
    throw new EvaluationError('EVALUATION_PERSISTENCE_FAILED', 'Unable to allocate a confined evaluation draft ID', {
      statusCode: 500, details: {},
    })
  }
  return value
}

const assertNewCaseAvailable = (input, cases) => {
  if (input.kind !== 'new' || !cases.some(item => item.case_id === input.definition.case_id)) return
  throw new EvaluationError('NEW_CASE_ID_COLLISION', `Evaluation case ID "${input.definition.case_id}" already exists`, {
    statusCode: 409, details: { case_id: input.definition.case_id },
  })
}

const sameSaveEffect = (input, record) => record?.schema_version === 2
  && record.kind === input.kind
  && record.target_suite === input.target_suite
  && record.actor === input.actor
  && record.case_id === input.definition.case_id
  && record.definition_digest === definitionDigest(input.definition)
  && record.supersedes_draft_id === input.supersedes_draft_id
  && record.base_case_id === input.base_case_id
  && record.base_case_digest === input.base_case_digest

const activityEffect = record => ({
  event_id: `journey:evaluation-draft:${record.draft_id}`,
  type: 'evaluation.draft.saved', actor: record.actor,
  summary: `Saved inactive evaluation draft ${record.draft_id}`,
  artifact_id: record.draft_id, artifact_digest: record.definition_digest,
  evidence_refs: record.supersedes_draft_id ? [record.supersedes_draft_id] : [],
  application_state: 'not-enabled',
})

const persistRecordActivity = async (persistActivity, record) => {
  try { await persistActivity(activityEffect(record)) } catch (error) { throw persistenceError('persist', error) }
}

export function createEvaluationDraftStore({
  stateRoot, catalog, now = () => new Date().toISOString(), identity = randomUUID,
  persistActivity = async () => null, afterDraftPersisted = async () => {},
}) {
  const root = join(stateRoot, 'evaluation-drafts')
  const recordsWithContext = async (cases = null) => {
    const governedCases = cases ?? await catalogCases(catalog)
    try {
      return validateDraftGraph((await readRecords(root)).map(record => describeDraftRecord(record, governedCases)))
    } catch (error) {
      throw persistenceError('read', error)
    }
  }
  const list = async () => withLatest(await recordsWithContext())
  const get = async (draftId) => {
    const result = (await list()).find(record => record.draft_id === draftId)
    if (!result) throw unknownDraft(draftId)
    return result
  }
  const save = async (body) => {
    const initialCases = await catalogCases(catalog)
    const initialGoverned = body?.kind === 'edit' ? initialCases.find(item => item.case_id === body.base_case_id) : null
    const initialInput = normalizeDraftSaveInput(body, initialGoverned)
    const mutex = createProcessMutex(join(root, '.series-claims'), claimName(draftSeriesId(initialInput)), {
      operationType: 'evaluation-draft.save', busyLabel: 'Evaluation draft series claim',
    })
    return mutex.run(async () => {
      const cases = await catalogCases(catalog)
      const governed = body.kind === 'edit' ? cases.find(item => item.case_id === body.base_case_id) : null
      const input = normalizeDraftSaveInput(body, governed)
      assertNewCaseAvailable(input, cases)
      const records = await recordsWithContext(cases)
      const latest = latestDraftInSeries(records, draftSeriesId(input))
      if (sameSaveEffect(input, latest)) {
        await persistRecordActivity(persistActivity, latest)
        return Object.freeze({ ...latest, is_latest: true })
      }
      const transition = assertDraftTransition(input, records)
      if (latest?.schema_version === 2) await persistRecordActivity(persistActivity, latest)
      const record = createDraftRevision({
        input, draftId: safeDraftId(identity()), createdAt: now(),
        legacySourceDraftId: transition.legacySourceDraftId,
      })
      try {
        validateDraftGraph([...records, validatePersistedDraftRecord(record, record.draft_id)])
        if (await exists(join(root, `${record.draft_id}.json`))) {
          throw new EvaluationError('EVALUATION_PERSISTENCE_FAILED', 'Evaluation draft ID already exists')
        }
        await writeExclusive(root, `${record.draft_id}.json`, record)
        await afterDraftPersisted({ record })
        await persistRecordActivity(persistActivity, record)
      } catch (error) {
        throw persistenceError('persist', error)
      }
      return Object.freeze({ ...record, is_latest: true })
    })
  }
  return Object.freeze({ list, get, save })
}
