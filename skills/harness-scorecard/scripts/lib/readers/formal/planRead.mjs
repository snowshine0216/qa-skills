// I/O: the plan folders under output/qa-test-plan/. A folder with a model (model/ or formal/coverage.json)
// gives its coverage record, its Results table rows, its arrows, compare, walks and model rows (planModel.mjs)
// and a plan row; a folder with the same feature key
// and no model gives a plan row too (the side by side, SPEC-scorecard-formal-tab §3).
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { coverageFacts, pointerFacts } from './records.mjs'
import { parseResultsTable } from './resultsTable.mjs'
import { alignmentRows, caseCount, ownerTime, questionCount } from './planText.mjs'
import { dayOf, featureKeyOf, formalRow, projectOf } from './rows.mjs'
import { readJson, readJsonLines, readText, realOrSelf, subdirInside, subdirs } from './files.mjs'
import { modelExtras } from './planModel.mjs'

const NOT_PLANS = new Set(['models'])
const hasModel = (dir) => existsSync(join(dir, 'model')) || existsSync(join(dir, 'formal', 'coverage.json'))

// formalDir / modelDir: the real formal/ and model/ folders (subdirInside), or null when absent or refused.
const readCoverage = (formalDir, folder, ref) => {
  if (!formalDir) return { quarantine: [] }
  const json = readJson(join(formalDir, 'coverage.json'), ref)
  if (!json.value) return { quarantine: json.quarantine ? [json.quarantine] : [] }
  const built = coverageFacts(json.value, folder)
  if (built.problems) return { quarantine: [{ ref, reason: 'FORMAL_RECORD_INVALID', detail: built.problems.join('; ') }] }
  return { facts: built.facts, hash: json.hash, quarantine: [] }
}

// read: the one read of model/coverage.md (its arrow table is read from the same text, planModel.mjs).
const readResults = (read, ref) => {
  if (read.text === undefined) return { rows: [], quarantine: read.quarantine ? [read.quarantine] : [] }
  const table = parseResultsTable(read.text)
  if (!table.found) return { rows: [], quarantine: [{ ref, reason: 'RESULTS_TABLE_MISSING', detail: null }] }
  return { rows: table.rows, hash: read.hash, quarantine: table.problems.map((detail) => ({ ref, reason: 'RESULTS_ROW_INVALID', detail })) }
}

// runs.jsonl (formal-tlc-run-pointer/v1): one line per TLC run of the plan; a line that breaks the shape is
// quarantined by line number and the rest still count.
const readRunIndex = (formalDir, ref) => {
  if (!formalDir) return { runs: [], quarantine: [] }
  const read = readJsonLines(join(formalDir, 'runs.jsonl'), ref)
  if (!read.lines) return { runs: [], quarantine: read.quarantine ? [read.quarantine] : [] }
  const parsed = read.lines.map((l) => ('value' in l ? { line: l.line, ...pointerFacts(l.value) } : { line: l.line, unparseable: true }))
  const quarantine = parsed.filter((p) => !p.facts).map((p) => ({ ref: `${ref}#L${p.line}`, reason: p.unparseable ? 'JSON_UNPARSEABLE' : 'FORMAL_RECORD_INVALID', detail: p.problems?.join('; ') ?? null }))
  return { runs: parsed.filter((p) => p.facts).map((p) => p.facts), quarantine }
}

const textOf = (dir, name) => readText(join(dir, name), name).text ?? null

const planFacts = (dir, folder, model) => {
  const frozen = readJson(join(dir, 'draft.frozen.json'), 'draft.frozen.json').value ?? null
  const trace = readJsonLines(join(dir, 'trace.jsonl'), 'trace.jsonl').values ?? []
  const briefing = textOf(dir, 'briefing.md')
  return {
    facts: {
      kind: 'plan', folder, key: featureKeyOf(folder), hasModel: model, cases: caseCount(frozen),
      questions: questionCount([textOf(dir, 'test-plan.md'), briefing]), alignmentRows: alignmentRows(briefing), ...ownerTime(trace),
    },
    dates: [frozen?.frozenAt, trace.find((r) => typeof r?.ts === 'string')?.ts],
  }
}

// A symlinked formal/ or model/ is followed only when it stays inside the real output root.
const subdirsOf = (dir, ref, rootReal) => {
  const formal = subdirInside(join(dir, 'formal'), rootReal, `${ref}/formal`)
  const model = subdirInside(join(dir, 'model'), rootReal, `${ref}/model`)
  return { formalDir: formal.dir ?? null, modelDir: model.dir ?? null, quarantine: [formal.quarantine, model.quarantine].filter(Boolean) }
}

const modelParts = (dir, folder, readAt, planDay, rootReal) => {
  const ref = `qa-test-plan/${folder}`
  const subs = subdirsOf(dir, ref, rootReal)
  const coverage = readCoverage(subs.formalDir, folder, `${ref}/formal/coverage.json`)
  const coverageMd = subs.modelDir ? readText(join(subs.modelDir, 'coverage.md'), `${ref}/model/coverage.md`) : { missing: true }
  const results = readResults(coverageMd, `${ref}/model/coverage.md`)
  const index = readRunIndex(subs.formalDir, `${ref}/formal/runs.jsonl`)
  const day = dayOf([coverage.facts?.at], planDay)
  const project = projectOf(folder)
  const row = (kind, key, facts, rowRef, hash) => formalRow({ kind, key, date: day, project, facts, ref: rowRef, hash, readAt })
  const extras = modelExtras({ dirs: subs, coverageMd, folder, ref, indexedRuns: index.runs, row })
  const coverageRow = coverage.facts ? [formalRow({ kind: 'coverage', key: folder, date: day, project, facts: coverage.facts, ref: `${ref}/formal/coverage.json`, hash: coverage.hash, readAt })] : []
  const resultRows = results.rows.map((r) => formalRow({
    kind: 'result', key: `${folder}:${r.n}`, date: day, project, ref: `${ref}/model/coverage.md`, hash: results.hash ?? null, readAt,
    facts: { kind: 'result', folder, n: r.n, result: r.result, resultKind: r.kind, wentTo: r.wentTo, placements: r.placements, placed: r.placed },
  }))
  return { rows: [...coverageRow, ...resultRows, ...extras.rows], indexedRuns: index.runs, quarantine: [...subs.quarantine, ...coverage.quarantine, ...results.quarantine, ...index.quarantine, ...extras.quarantine] }
}

const readFolder = (root, folder, model, readAt, rootReal) => {
  const dir = join(root, folder)
  const plan = planFacts(dir, folder, model)
  const planDay = dayOf(plan.dates, readAt)
  const parts = model ? modelParts(dir, folder, readAt, planDay, rootReal) : { rows: [], indexedRuns: [], quarantine: [] }
  const planRow = formalRow({ kind: 'plan', key: folder, date: planDay, project: projectOf(folder), facts: { ...plan.facts, runsIndexed: parts.indexedRuns.length, indexedRuns: parts.indexedRuns }, ref: `qa-test-plan/${folder}`, readAt })
  return { rows: [...parts.rows, planRow], quarantine: parts.quarantine }
}

// root: output/qa-test-plan; outputRoot: output/ (a symlinked formal/ or model/ must resolve inside it).
export const readPlanFolders = (root, readAt, outputRoot = root) => {
  const rootReal = realOrSelf(outputRoot)
  const folders = subdirs(root).filter((f) => !NOT_PLANS.has(f))
  const models = folders.filter((f) => hasModel(join(root, f)))
  const keys = new Set(models.map(featureKeyOf).filter(Boolean))
  const partners = folders.filter((f) => !models.includes(f) && keys.has(featureKeyOf(f)))
  const read = [...models, ...partners].sort().map((f) => readFolder(root, f, models.includes(f), readAt, rootReal))
  return { rows: read.flatMap((r) => r.rows), quarantine: read.flatMap((r) => r.quarantine), itemsRead: read.length }
}
