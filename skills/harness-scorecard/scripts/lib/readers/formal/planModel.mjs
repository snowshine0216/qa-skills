// I/O: what a model plan adds for the integration visuals (SPEC formal-integration S3): one arrow row per
// model/coverage.md arrow, the optional formal/compare.json and formal/walks.json records, and a model row (the
// module and the plain words of its rules, from the feature .tla). A missing optional record is no row and no
// quarantine; a bad one is quarantined with a reason, never guessed.
import { join } from 'node:path'
import { cfgInvariants } from '../../../../../qa-test-plan/scripts/lib/formal/baseRules.mjs'
import { parseArrowTable } from './arrowTable.mjs'
import { compareFacts } from './compareRecord.mjs'
import { walksFacts } from './walksRecord.mjs'
import { parseRuleNotes } from './ruleNotes.mjs'
import { filesIn, readJson, readText } from './files.mjs'

const SAFE_MODULE = /^\w+$/
const NONE = Object.freeze({ arrows: [], quarantine: [] })

// coverageMd: the one read of model/coverage.md, shared with the Results table (which reports a bad read).
const arrowsOf = (coverageMd, ref) => {
  if (coverageMd.text === undefined) return NONE
  const table = parseArrowTable(coverageMd.text)
  if (!table.found) return { arrows: [], quarantine: [{ ref, reason: 'ARROW_TABLE_MISSING', detail: null }] }
  return { arrows: table.arrows, hash: coverageMd.hash, quarantine: table.problems.map((detail) => ({ ref, reason: 'ARROW_ROW_INVALID', detail })) }
}

const optionalRecord = (formalDir, name, ref, toFacts, folder) => {
  if (!formalDir) return { quarantine: [] }
  const json = readJson(join(formalDir, name), ref)
  if (json.missing) return { quarantine: [] }
  if (json.quarantine) return { quarantine: [json.quarantine] }
  const built = toFacts(json.value, folder)
  if (built.problems) return { quarantine: [{ ref, reason: 'FORMAL_RECORD_INVALID', detail: built.problems.join('; ') }] }
  return { facts: built.facts, hash: json.hash, quarantine: [] }
}

// The module: the newest indexed run that names one, else the only .tla in model/.
const moduleOf = (modelDir, indexedRuns) => {
  const named = indexedRuns.findLast((r) => typeof r.module === 'string')?.module
  if (named) return named
  const tlas = filesIn(modelDir, '.tla')
  return tlas.length === 1 ? tlas[0].slice(0, -'.tla'.length) : null
}

// The rules: the INVARIANTs of every cfg in model/.
const ruleNamesOf = (modelDir) => [...new Set(filesIn(modelDir, '.cfg').flatMap((f) => cfgInvariants(readText(join(modelDir, f), f).text ?? '')))]

const modelOf = (modelDir, folder, indexedRuns) => {
  const module = moduleOf(modelDir, indexedRuns)
  if (!module || !SAFE_MODULE.test(module)) return { facts: { kind: 'model', folder, module: null, ruleNotes: null }, file: null, hash: null }
  const tla = readText(join(modelDir, `${module}.tla`), `${module}.tla`)
  const ruleNotes = tla.text === undefined ? null : parseRuleNotes(tla.text, ruleNamesOf(modelDir))
  return { facts: { kind: 'model', folder, module, ruleNotes }, file: `${module}.tla`, hash: tla.hash ?? null }
}

// dirs: { formalDir, modelDir } (real, or null); ref: qa-test-plan/<folder>; row(kind, key, facts, ref, hash) → a row.
export const modelExtras = ({ dirs, coverageMd, folder, ref, indexedRuns, row }) => {
  const arrows = dirs.modelDir ? arrowsOf(coverageMd, `${ref}/model/coverage.md`) : NONE
  const compare = optionalRecord(dirs.formalDir, 'compare.json', `${ref}/formal/compare.json`, compareFacts, folder)
  const walks = optionalRecord(dirs.formalDir, 'walks.json', `${ref}/formal/walks.json`, walksFacts, folder)
  const model = dirs.modelDir ? modelOf(dirs.modelDir, folder, indexedRuns) : null
  const rows = [
    ...arrows.arrows.map((a) => row('arrow', `${folder}:${a.n}`, { kind: 'arrow', folder, ...a }, `${ref}/model/coverage.md`, arrows.hash ?? null)),
    ...(compare.facts ? [row('compare', folder, compare.facts, `${ref}/formal/compare.json`, compare.hash)] : []),
    ...(walks.facts ? [row('walks', folder, walks.facts, `${ref}/formal/walks.json`, walks.hash)] : []),
    ...(model ? [row('model', folder, model.facts, model.file ? `${ref}/model/${model.file}` : `${ref}/model`, model.hash)] : []),
  ]
  return { rows, quarantine: [...arrows.quarantine, ...compare.quarantine, ...walks.quarantine] }
}
