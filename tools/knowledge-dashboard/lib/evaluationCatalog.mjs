import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  definitionDigest,
  normalizeEvaluationCaseDefinition,
  RETRIEVAL_SUITES,
} from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { EvaluationError } from './evaluationErrors.mjs'
import { referenceId } from './referenceReader.mjs'

const SUITES = Object.freeze({
  phase0: Object.freeze({ label: 'Phase 0', purpose: 'Feature-purpose and source-family retrieval', dataset: 'knowledge/inventory/artifacts.json' }),
  phase45: Object.freeze({ label: 'Phase 4.5', purpose: 'Cross-functional pattern retrieval and substitution exclusion', dataset: 'knowledge/cross-functional/' }),
})
const FILES = Object.freeze({
  phase0: Object.freeze(['phase0-retrieval.json', 'phase0.json']),
  phase45: Object.freeze(['phase45-retrieval.json', 'phase45.json']),
})
const SOURCES = Object.freeze({
  'domain:session-filtering': 'domain/session-aware-filtering.md',
  'xf:error-dismiss': 'cross-functional/error-dismiss.md',
  'xf:upload-security': 'cross-functional/upload-security-recovery.md',
})
const REQUIRED_DRAFT_KEYS = Object.freeze(['case_id', 'suite', 'query', 'dataset', 'expected_result', 'required_positives', 'hard_negatives', 'gates'])
const exists = async path => { try { await access(path); return true } catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false; throw error } }
const parse = async path => JSON.parse(await readFile(path, 'utf8'))
const jsonLabel = name => `evaluation/${name}`

const findFile = async (root, names) => {
  for (const name of names) if (await exists(join(root, name))) return name
  throw new EvaluationError('EVALUATION_SUITE_MISSING', `Missing governed evaluation suite: ${names[0]}`, {
    details: { suite: names[0].split('-')[0].split('.')[0], candidates: [...names] },
  })
}

const parseSuite = async (caseRoot, suite, file) => {
  try { return await parse(join(caseRoot, file)) } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    throw new EvaluationError('EVALUATION_SUITE_JSON_INVALID', `Governed ${suite} evaluation suite ${file} contains invalid JSON`, {
      details: { suite, file },
    })
  }
}

const assertSuiteDocument = (suite, file, value) => {
  if (value?.schema_version !== 1 || value?.suite !== suite || !Array.isArray(value?.cases)) {
    throw new EvaluationError('EVALUATION_SUITE_INVALID', `Invalid governed ${suite} schema-v1 evaluation suite`, {
      details: { suite, file },
    })
  }
}

const caseDisplay = (suite, definition, file) => Object.freeze({
  suite_label: SUITES[suite].label,
  purpose: SUITES[suite].purpose,
  query: definition.query,
  expected_result: definition.required_behavior,
  dataset: SUITES[suite].dataset,
  cutoff: definition.limit,
  gates: { ...definition.gates },
  snapshots: {
    as_of: definition.as_of,
    source_snapshot_id: definition.source_snapshot_id,
    knowledge_snapshot_id: definition.knowledge_snapshot_id,
  },
  json_reference: { reference_id: referenceId('evaluation-cases', file), label: jsonLabel(file) },
})

const withDisplayAliases = record => Object.freeze({
  ...record,
  ...record.display,
  required_positives: [...record.definition.positives],
  hard_negatives: [...record.definition.negatives],
})

const normalizeCase = (suite, file, candidate, index) => {
  try { return normalizeEvaluationCaseDefinition(suite, candidate) } catch (error) {
    throw new EvaluationError('EVALUATION_CASE_DEFINITION_INVALID', `Governed ${suite} evaluation case "${candidate?.case_id ?? index}" is invalid`, {
      details: { suite, file, index, case_id: candidate?.case_id ?? null, reason: error.message },
    })
  }
}

const readSuite = async (caseRoot, suite) => {
  const file = await findFile(caseRoot, FILES[suite])
  const value = await parseSuite(caseRoot, suite, file)
  assertSuiteDocument(suite, file, value)
  return value.cases.map((candidate, index) => {
    const definition = normalizeCase(suite, file, candidate, index)
    return withDisplayAliases({
      case_id: definition.case_id,
      suite,
      definition,
      definition_digest: definitionDigest(definition),
      display: caseDisplay(suite, definition, file),
    })
  })
}

const assertUniqueCaseIds = (cases) => {
  cases.reduce((seen, testCase) => {
    const existing = seen.get(testCase.case_id)
    if (existing) {
      throw new EvaluationError(
        'EVALUATION_CASE_ID_COLLISION',
        `Evaluation case ID "${testCase.case_id}" exists in both ${existing.suite} and ${testCase.suite}`,
        { statusCode: 409, details: { case_id: testCase.case_id, suites: [existing.suite, testCase.suite] } },
      )
    }
    return new Map([...seen, [testCase.case_id, testCase]])
  }, new Map())
  return cases
}

const loadDefinitions = async caseRoot => assertUniqueCaseIds(
  (await Promise.all(RETRIEVAL_SUITES.map(suite => readSuite(caseRoot, suite)))).flat(),
)

const suiteRows = cases => {
  const rows = RETRIEVAL_SUITES.map((id) => {
    const matching = cases.filter(item => item.suite === id)
    return Object.freeze({ id, purpose: SUITES[id].purpose, dataset: SUITES[id].dataset, case_count: matching.length, gates: { ...(matching[0]?.definition.gates ?? {}) } })
  })
  return Object.freeze([
    Object.freeze({ id: 'retrieval-all', purpose: 'Run every governed retrieval check together', dataset: 'All pinned retrieval datasets', case_count: cases.length, gates: Object.fromEntries(rows.map(row => [row.id, row.gates])) }),
    ...rows,
  ])
}

const latestResult = async (evaluationRoot, suite, caseId) => {
  if (!await exists(evaluationRoot)) return null
  const entries = (await readdir(evaluationRoot, { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).toSorted((left, right) => right.name.localeCompare(left.name))
  for (const entry of entries) {
    const path = join(evaluationRoot, entry.name, 'result.json')
    if (!await exists(path)) continue
    const result = await parse(path)
    const suiteResult = (result.suites ?? []).find(item => item.suite === suite)
    const found = (suiteResult?.cases ?? []).find(item => item.case_id === caseId)
    if (found) return { run_id: entry.name, ...found }
  }
  return null
}

const sourceReference = async (knowledgeRoot, artifactId) => {
  const path = SOURCES[artifactId]
  if (!path || !await exists(join(knowledgeRoot, path))) return { artifact_id: artifactId, source: null, content: null }
  return { artifact_id: artifactId, source: `knowledge/${path}`, reference_id: referenceId('knowledge', path), content: await readFile(join(knowledgeRoot, path), 'utf8') }
}

const assertDraft = body => {
  const keys = Object.keys(body ?? {})
  const unknown = keys.find(key => !REQUIRED_DRAFT_KEYS.includes(key))
  if (unknown) throw new Error(`Unknown evaluation draft field: ${unknown}`)
  const missing = REQUIRED_DRAFT_KEYS.find(key => body?.[key] === undefined || (typeof body[key] === 'string' && !body[key].trim()))
  if (missing) throw new Error(`Evaluation draft requires ${missing}`)
  if (!RETRIEVAL_SUITES.includes(body.suite)) throw new Error('Evaluation draft suite is unsupported')
  if (!Array.isArray(body.required_positives) || !Array.isArray(body.hard_negatives) || !body.gates || Array.isArray(body.gates) || typeof body.gates !== 'object') throw new Error('Evaluation draft positives, negatives, and gates are invalid')
  return Object.freeze({ ...body, required_positives: [...body.required_positives], hard_negatives: [...body.hard_negatives], gates: { ...body.gates } })
}

export function createEvaluationCatalog({ caseRoot, knowledgeRoot, evaluationRoot, stateRoot, now = () => new Date().toISOString(), identity = () => crypto.randomUUID() }) {
  const list = async () => {
    const cases = await loadDefinitions(caseRoot)
    return Object.freeze({ suites: suiteRows(cases), cases: Object.freeze(cases) })
  }
  const dossier = async caseId => {
    const testCase = (await loadDefinitions(caseRoot)).find(item => item.case_id === caseId)
    if (!testCase) throw new EvaluationError('EVALUATION_CASE_NOT_FOUND', `Unknown evaluation case "${caseId}"`, { statusCode: 404, details: { case_id: caseId } })
    const [positives, negatives, result] = await Promise.all([
      Promise.all(testCase.definition.positives.map(id => sourceReference(knowledgeRoot, id))),
      Promise.all(testCase.definition.negatives.map(id => sourceReference(knowledgeRoot, id))),
      latestResult(evaluationRoot, testCase.suite, caseId),
    ])
    const dossier = Object.freeze({ required_positive_references: positives, hard_negative_references: negatives, latest_result: result })
    return Object.freeze({ ...testCase, ...dossier, dossier })
  }
  const referenceEntries = async () => {
    const files = await Promise.all(RETRIEVAL_SUITES.map(suite => findFile(caseRoot, FILES[suite])))
    const caseEntries = files.map(path => ({ id: referenceId('evaluation-cases', path), root: caseRoot, path, label: jsonLabel(path), content_type: 'application/json' }))
    const sourceEntries = (await Promise.all(Object.entries(SOURCES).map(async ([artifactId, path]) => await exists(join(knowledgeRoot, path)) ? { id: referenceId('knowledge', path), root: knowledgeRoot, path, label: `knowledge/${path}`, content_type: path.endsWith('.json') ? 'application/json' : 'text/markdown', artifact_id: artifactId } : null))).filter(Boolean)
    return [...caseEntries, ...sourceEntries]
  }
  const saveDraft = async body => {
    const value = assertDraft(body)
    const draft = Object.freeze({ schema_version: 1, draft_id: identity(), ...value, application_state: 'not-enabled', enabled: false, created_at: now() })
    const root = join(stateRoot, 'evaluation-drafts')
    await mkdir(root, { recursive: true })
    await writeFile(join(root, `${draft.draft_id}.json`), `${JSON.stringify(draft, null, 2)}\n`, { flag: 'wx' })
    return draft
  }
  return Object.freeze({ list, dossier, referenceEntries, saveDraft })
}
