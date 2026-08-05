import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, open, readFile, readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import {
  assertDraftTransition,
  createDraftRevision,
  describeDraftRecord,
  draftSeriesId,
  latestDraftInSeries,
  normalizeDraftSaveInput,
} from './evaluationDraftModel.mjs'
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

const readRecords = async root => {
  try {
    const names = (await readdir(root)).filter(name => name.endsWith('.json')).toSorted()
    return await Promise.all(names.map(async name => JSON.parse(await readFile(join(root, name), 'utf8'))))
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

export function createEvaluationDraftStore({ stateRoot, catalog, now = () => new Date().toISOString(), identity = () => crypto.randomUUID() }) {
  const root = join(stateRoot, 'evaluation-drafts')
  const recordsWithContext = async (cases = null) => {
    const governedCases = cases ?? await catalogCases(catalog)
    return (await readRecords(root)).map(record => describeDraftRecord(record, governedCases))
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
      const transition = assertDraftTransition(input, records)
      const record = createDraftRevision({
        input, draftId: safeDraftId(identity()), createdAt: now(),
        legacySourceDraftId: transition.legacySourceDraftId,
      })
      try {
        if (await exists(join(root, `${record.draft_id}.json`))) {
          throw new EvaluationError('EVALUATION_PERSISTENCE_FAILED', 'Evaluation draft ID already exists')
        }
        await writeExclusive(root, `${record.draft_id}.json`, record)
      } catch (error) {
        throw persistenceError('persist', error)
      }
      return Object.freeze({ ...record, is_latest: true })
    })
  }
  return Object.freeze({ list, get, save })
}
