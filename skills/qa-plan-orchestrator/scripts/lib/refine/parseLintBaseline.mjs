// Strict-grammar lint gate for the refine baseline (spec §5 step 0): enforces
// the 4-space-multiple indent grammar required by the downstream qa-browser-test
// parser (parseQaPlan.mjs indentLevel() rounds spaces/4 — off-grid indents
// silently mis-level; ADR 0012). DELIBERATELY stricter than qaPlanValidators'
// permissive parseDraftScenarioEntries: content can be validator-parseable yet
// still corrupt downstream execution. Reports only; never reformats. Moved
// verbatim out of refine.mjs (batch-7, step 1) — refine.mjs's runRefine calls
// this at the very top, before the UX gate or the no-op gate, and halts
// (HALT_REFINE_PARSE, exit 4 on stderr) rather than auto-fixing a hand-edit.
import { BULLET_RE } from '../scenarioOps/scenarioBlockEngine.mjs'
import { parseSectionTree } from '../scenarioOps/sectionLocator.mjs'
import { findDuplicateTopLevelSections } from './lintRefinedPlan.mjs'

export function parseLintBaseline(markdown) {
  const lines = String(markdown || '').split('\n')
  const regions = []
  lines.forEach((line, idx) => {
    const m = line.match(BULLET_RE)
    if (!m) return
    if (m[1].length % 4 !== 0) {
      regions.push({ line: idx + 1, expectedIndent: 'a multiple of 4 spaces', got: `${m[1].length} spaces` })
    }
  })
  findDuplicateTopLevelSections(parseSectionTree(lines)).forEach((node) => {
    regions.push({ line: node.start + 1, expectedIndent: 'a unique top-level section title', got: `duplicate section "${node.title}"` })
  })
  return { ok: regions.length === 0, regions }
}

// Pure: renders the HALT_REFINE_PARSE block (spec §5 step 0) — per-region line
// numbers + the expected indent shape. Report-only; the baseline is never rewritten.
export function formatHaltRefineParse(regions, finalPath) {
  return [
    `HALT_REFINE_PARSE: ${regions.length} unparseable region(s) in ${finalPath}`,
    ...regions.map((r) => `  line ${r.line}: expected ${r.expectedIndent}, got ${r.got}`),
    'Hand-edits are never auto-reformatted — fix the indentation by hand, then re-run --refine.',
  ].join('\n')
}
