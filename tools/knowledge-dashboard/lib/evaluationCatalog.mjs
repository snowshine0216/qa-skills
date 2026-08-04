import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { referenceId } from './referenceReader.mjs'

const SUITES = Object.freeze({
  phase0: { purpose: 'Feature-purpose and source-family retrieval', dataset: 'knowledge/inventory/artifacts.json' },
  phase45: { purpose: 'Cross-functional pattern retrieval and substitution exclusion', dataset: 'knowledge/cross-functional/' },
  golden: { purpose: 'Candidate plan coverage against XMind-backed obligations', dataset: 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/BCVE-6124/' },
})
const FILES = Object.freeze({
  phase0: ['phase0.json', 'phase0-retrieval.json'],
  phase45: ['phase45.json', 'phase45-retrieval.json'],
  golden: ['golden.json', 'golden-plans.json'],
})
const SOURCES = Object.freeze({
  'domain:session-filtering': 'domain/session-aware-filtering.md',
  'xf:error-dismiss': 'cross-functional/error-dismiss.md',
  'xf:upload-security': 'cross-functional/upload-security-recovery.md',
})
const REQUIRED_DRAFT_KEYS = Object.freeze(['case_id', 'suite', 'query', 'dataset', 'expected_result', 'required_positives', 'hard_negatives', 'gates'])
const exists = async path => { try { await access(path); return true } catch (error) { if (error.code === 'ENOENT') return false; throw error } }
const parse = async path => JSON.parse(await readFile(path, 'utf8'))
const casesOf = value => Array.isArray(value) ? value : Array.isArray(value.cases) ? value.cases : [value]
const suiteOf = (value, fallback) => value.suite ?? fallback
const jsonLabel = name => `evaluation/${name}`
const contentType = name => name.endsWith('.json') ? 'application/json' : 'text/markdown'

const findFile = async (root, names) => {
  for (const name of names) if (await exists(join(root, name))) return name
  return null
}

const normalizeCase = ({ definition, suite, file }) => Object.freeze({
  case_id: definition.case_id,
  suite,
  query: definition.query ?? `Compare ${definition.case_id} with its governed obligations.`,
  expected_result: definition.expected_result ?? definition.required_behavior ?? 'Meet every governed coverage and traceability gate.',
  dataset: definition.dataset ?? SUITES[suite].dataset,
  cutoff: definition.cutoff ?? definition.limit ?? null,
  json_reference: { reference_id: referenceId('evaluation-cases', file), label: jsonLabel(file) },
  required_positives: definition.required_positives ?? definition.positives ?? [],
  hard_negatives: definition.hard_negatives ?? definition.negatives ?? [],
  gates: definition.gates ?? {},
  snapshots: {
    as_of: definition.as_of ?? null,
    source_snapshot_id: definition.source_snapshot_id ?? null,
    knowledge_snapshot_id: definition.knowledge_snapshot_id ?? null,
  },
  candidate_files: definition.candidate_files ?? (suite === 'golden' ? ['reference-plan.md', 'coverage-obligations.json', 'source-hierarchy.json'] : []),
  component_base: definition.path ?? null,
})

const loadDefinitions = async caseRoot => {
  const groups = await Promise.all(Object.entries(FILES).map(async ([suite, names]) => {
    const file = await findFile(caseRoot, names)
    if (!file) return []
    const value = await parse(join(caseRoot, file))
    return casesOf(value).map(definition => normalizeCase({ definition, suite: suiteOf(definition, suite), file }))
  }))
  return groups.flat()
}

const suiteRows = cases => {
  const rows = Object.entries(SUITES).map(([id, metadata]) => {
    const matching = cases.filter(item => item.suite === id)
    return { id, ...metadata, dataset: matching[0]?.dataset ?? metadata.dataset, case_count: matching.length, gates: matching[0]?.gates ?? {} }
  })
  return [{ id: 'all', purpose: 'Run every retrieval and golden-plan check together', dataset: 'All pinned datasets', case_count: cases.length, gates: Object.fromEntries(rows.map(row => [row.id, row.gates])) }, ...rows]
}

const latestResult = async (evaluationRoot, caseId) => {
  if (!await exists(evaluationRoot)) return null
  const entries = (await readdir(evaluationRoot, { withFileTypes: true })).filter(entry => entry.isDirectory()).toSorted((a, b) => b.name.localeCompare(a.name))
  for (const entry of entries) {
    const path = join(evaluationRoot, entry.name, 'result.json')
    if (!await exists(path)) continue
    const result = await parse(path)
    const found = (result.suites ?? []).flatMap(suite => suite.cases ?? []).find(item => item.case_id === caseId)
    if (found) return { run_id: entry.name, ...found }
  }
  return null
}

const sourceReference = async (knowledgeRoot, artifactId) => {
  const path = SOURCES[artifactId]
  if (!path || !await exists(join(knowledgeRoot, path))) return { artifact_id: artifactId, source: null, content: null }
  return {
    artifact_id: artifactId,
    source: `knowledge/${path}`,
    reference_id: referenceId('knowledge', path),
    content: await readFile(join(knowledgeRoot, path), 'utf8'),
  }
}

const assertDraft = body => {
  const keys = Object.keys(body ?? {})
  const unknown = keys.find(key => !REQUIRED_DRAFT_KEYS.includes(key))
  if (unknown) throw new Error(`Unknown evaluation draft field: ${unknown}`)
  const missing = REQUIRED_DRAFT_KEYS.find(key => body?.[key] === undefined || (typeof body[key] === 'string' && !body[key].trim()))
  if (missing) throw new Error(`Evaluation draft requires ${missing}`)
  if (!SUITES[body.suite]) throw new Error('Evaluation draft suite is unsupported')
  if (!Array.isArray(body.required_positives) || !Array.isArray(body.hard_negatives) || !body.gates || Array.isArray(body.gates) || typeof body.gates !== 'object') throw new Error('Evaluation draft positives, negatives, and gates are invalid')
  return Object.freeze({ ...body, required_positives: [...body.required_positives], hard_negatives: [...body.hard_negatives], gates: { ...body.gates } })
}

export function createEvaluationCatalog({ caseRoot, knowledgeRoot, evaluationRoot, stateRoot, repoRoot = caseRoot, now = () => new Date().toISOString(), identity = () => crypto.randomUUID() }) {
  const componentReference = async (testCase, label) => {
    const root = testCase.component_base ? repoRoot : caseRoot
    const path = testCase.component_base ? `${testCase.component_base}/${label}` : `${testCase.case_id.replace(/^GOLDEN-/, '')}/${label}`
    return await exists(join(root, path)) ? { reference_id: referenceId('evaluation-component', path), root, path, label, content_type: contentType(label) } : { label }
  }
  const list = async () => { const cases = await loadDefinitions(caseRoot); return Object.freeze({ suites: suiteRows(cases), cases }) }
  const dossier = async caseId => {
    const testCase = (await loadDefinitions(caseRoot)).find(item => item.case_id === caseId)
    if (!testCase) throw new Error(`Unknown evaluation case "${caseId}"`)
    const [positives, negatives, result] = await Promise.all([
      Promise.all(testCase.required_positives.map(id => sourceReference(knowledgeRoot, id))),
      Promise.all(testCase.hard_negatives.map(id => sourceReference(knowledgeRoot, id))),
      latestResult(evaluationRoot, caseId),
    ])
    const components = await Promise.all(testCase.candidate_files.map(label => componentReference(testCase, label)))
    return Object.freeze({ ...testCase, required_positive_references: positives, hard_negative_references: negatives, component_references: components.map(({ root, path, content_type, ...value }) => value), latest_result: result })
  }
  const referenceEntries = async () => {
    const definitions = await Promise.all(Object.values(FILES).map(names => findFile(caseRoot, names)))
    const caseEntries = definitions.filter(Boolean).map(path => ({ id: referenceId('evaluation-cases', path), root: caseRoot, path, label: jsonLabel(path), content_type: 'application/json' }))
    const sourceEntries = (await Promise.all(Object.entries(SOURCES).map(async ([artifactId, path]) => await exists(join(knowledgeRoot, path)) ? { id: referenceId('knowledge', path), root: knowledgeRoot, path, label: `knowledge/${path}`, content_type: contentType(path), artifact_id: artifactId } : null))).filter(Boolean)
    const cases = await loadDefinitions(caseRoot)
    const components = (await Promise.all(cases.flatMap(testCase => testCase.candidate_files.map(label => componentReference(testCase, label))))).filter(entry => entry.reference_id)
    return [...caseEntries, ...sourceEntries, ...components.map(({ reference_id, ...entry }) => ({ id: reference_id, ...entry }))]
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
