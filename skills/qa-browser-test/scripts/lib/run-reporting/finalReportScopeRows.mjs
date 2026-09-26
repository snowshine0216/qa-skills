// skills/qa-browser-test/scripts/lib/run-reporting/finalReportScopeRows.mjs
// PURE: qbt-final-report-excluded-block/v1 — which per-unit rows the final_report prompt
// renders, and how the units the frozen execution scope EXCLUDED are rendered instead.
//
// A 44cca384-shaped run (162 frozen browser units, 35 selected, 127 excluded) used to
// render every unit twice — once in the raw-input section, once in the verification
// evidence — and 127 of each pair were a `not executed ({"code":"EXECUTION_SCOPE_EXCLUDED",
// …<1.4 KB id list>})` block: ~190 KB of a 245 KB prompt saying nothing a reader could use.
// Excluded units are still counted (the tally is not touched — Total and Out of scope stay
// exact) but RENDER once, as one `## Excluded by scope` block with one bullet per
// source-scenario family. Family keys and titles come from reportFamilies.mjs; a unit the
// manifest does not know still lands in a family via its first `--` segment.
import { scenarioIdOfUnitId } from '../scenario-execution/scopeScenarioIds.mjs'
import { familyKeyCompare } from './reportFamilies.mjs'

const familyKeyOf = (families, unitId) => families?.unit_families?.[unitId] ?? scenarioIdOfUnitId(unitId)
const familyTitleOf = (families, familyKey) => families?.family_titles?.[familyKey] ?? null
const unitTitleOf = (families, unitId) => families?.unit_titles?.[unitId] ?? null

const groupByFamily = (excluded, families) => excluded.reduce((acc, result) => {
  const key = familyKeyOf(families, result.scenario_id)
  return acc.set(key, [...(acc.get(key) ?? []), result.scenario_id])
}, new Map())

/**
 * Pure: `rendered` = results whose status !== 'out_of_scope', input order — the ONLY list
 * either per-unit section renders; `excluded_by_family` = one entry per family owning at
 * least one out_of_scope result, sorted by familyKeyCompare, counts summing to the tally's
 * out_of_scope.
 */
export function partitionScopeRows({ scenarioResults = [], families = null } = {}) {
  const results = Array.isArray(scenarioResults) ? scenarioResults : []
  const rendered = results.filter((r) => r.status !== 'out_of_scope')
  const excluded = results.filter((r) => r.status === 'out_of_scope')
  const excluded_by_family = [...groupByFamily(excluded, families).entries()]
    .map(([family_key, unitIds]) => ({
      family_key,
      title: familyTitleOf(families, family_key),
      unit_ids: [...unitIds].sort(familyKeyCompare),
      count: unitIds.length,
    }))
    .sort((a, b) => familyKeyCompare(a.family_key, b.family_key))
  return { rendered, excluded_by_family }
}

// `### <unit id> — <title> — <STATUS> (<p>/<t> steps)` when the title is known; today's exact
// `### <unit id> — <STATUS> (<p>/<t> steps)` when it is not (byte-identical for v1 runs).
const scenarioHeading = (r, families) => {
  const title = unitTitleOf(families, r.scenario_id)
  const outcome = `${r.status.toUpperCase()} (${r.steps_pass}/${r.steps_total} steps)`
  return title ? `### ${r.scenario_id} — ${title} — ${outcome}` : `### ${r.scenario_id} — ${outcome}`
}

const supplied = (name, value) => value === undefined ? {} : { [name]: value }

const malformedAdmittedError = (error) => ({
  code: 'OTHER',
  message: `Malformed admitted error entry: ${JSON.stringify(error) ?? 'undefined'}`,
})

const admittedError = (error) => {
  if (error === null || typeof error !== 'object' || Array.isArray(error)) {
    return malformedAdmittedError(error)
  }
  const { code, component, message, detail, screenshot } = error
  return {
    ...supplied('code', code),
    ...supplied('component', component),
    ...supplied('message', message),
    ...supplied('detail', detail),
    ...supplied('screenshot', screenshot),
  }
}

const admittedErrors = (errors) => (errors || []).map(admittedError)

const renderAdmittedErrors = (errors) => {
  const rows = admittedErrors(errors)
  if (rows.length === 0) return ''
  return `  - Errors (admitted code/component/message/detail/screenshot):\n${rows.map((row) => `    - ${JSON.stringify(row)}`).join('\n')}`
}

// The raw-input per-unit blocks; observations/lessons rendering moved verbatim from
// finalReportBuilder.buildFinalReportPrompt.
export function renderScenarioRows({ rendered = [], families = null } = {}) {
  return rendered
    .map((r) => {
      const obsList = (r.observations || []).map(o => `    - ${o}`).join('\n')
      const lessons = (r.lessons || [])
        .map(l => typeof l === 'string' ? `    - ${l}` : `    - ${l.summary || ''}`)
        .join('\n')
      return [
        scenarioHeading(r, families),
        r.knowledge_required ? `  - Knowledge required: ${r.knowledge_required}` : '',
        renderAdmittedErrors(r.errors),
        obsList ? `  - Observations:\n${obsList}` : '',
        lessons ? `  - Lessons:\n${lessons}` : '',
      ].filter(Boolean).join('\n')
    })
    .join('\n\n')
}

// The selector's LABEL, never its frozen expression: for an ids selector the expression is
// the comma-joined id list (1.4 KB for the fixture) that this block exists to stop repeating.
function selectorLabel(scope) {
  const selector = scope?.selector
  if (!selector || selector.kind === 'all') return 'all'
  if (selector.kind === 'priority') return `priority ${selector.value}`
  const selected = Array.isArray(scope.selected_ids) ? scope.selected_ids : (selector.value ?? [])
  return `${selected.length} explicit unit ids`
}

const familyBullet = (family) => `- ${family.family_key} — ${family.title || '(untitled)'}: ${family.count} units excluded`

/**
 * Pure: '' when nothing was excluded, else the level-2 `## Excluded by scope` block — one
 * intro line (unit count, family count, selector label, pointer to execution_scope.json)
 * and one bullet per family. Placed by the prompt builder immediately before the Matrix.
 */
export function renderExcludedByScope({ excluded_by_family = [], executionScope = null } = {}) {
  if (!Array.isArray(excluded_by_family) || excluded_by_family.length === 0) return ''
  const units = excluded_by_family.reduce((sum, family) => sum + family.count, 0)
  const intro = `${units} units in ${excluded_by_family.length} scenario families were excluded by the frozen `
    + `execution scope (selector: ${selectorLabel(executionScope)}; authoritative list in \`execution_scope.json\`). `
    + 'They are counted as out_of_scope in the Summary and are not failures.'
  return `## Excluded by scope\n\n${intro}\n\n${excluded_by_family.map(familyBullet).join('\n')}\n`
}
