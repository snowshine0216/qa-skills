// I/O edge for S10 finding #9: splice the generated Phase-Loop Truth Table
// into the published workflow doc, between the two markers.
//
// Run it after adding or removing a PHASE_ORDER phase:
//   node skills/qa-plan-orchestrator/scripts/lib/docs/applyPhaseLegend.mjs
//
// Idempotent — re-running on an already-current doc rewrites the same bytes.
// The doc test (test/docs/phaseLegendDoc.test.mjs) is what makes forgetting to
// run it a failure rather than a slow drift.
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { LEGEND_START, LEGEND_END, renderPhaseLegendBlock } from './phaseLegend.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const WORKFLOW_HTML_PATH = resolve(skillRoot, 'docs', 'qa-plan-orchestrator-workflow.html')

/**
 * Pure: replace the marker-delimited region of `html` with the generated block.
 * Throws when a marker is missing — a silently un-spliced doc is the exact
 * failure mode this step exists to prevent.
 *
 * @param {string} html
 * @param {string} [block]
 * @returns {string}
 */
export function splicePhaseLegend(html, block = renderPhaseLegendBlock()) {
  const start = html.indexOf(LEGEND_START)
  const end = html.indexOf(LEGEND_END)
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`phase legend markers not found (or out of order) in the workflow doc`)
  }
  // `before` ends with the START marker's own indentation; the block carries
  // its own. Strip the former (horizontal whitespace only — never the newline)
  // so re-splicing an already-current doc is a fixed point rather than a
  // slow indent creep.
  const before = html.slice(0, start).replace(/[ \t]*$/, '')
  const after = html.slice(end + LEGEND_END.length)
  return `${before}${block}${after}`
}

/** Edge: rewrite the doc in place. Returns true when the bytes changed. */
export async function applyPhaseLegend(htmlPath = WORKFLOW_HTML_PATH) {
  const current = await readFile(htmlPath, 'utf8')
  const next = splicePhaseLegend(current)
  if (next === current) return false
  await writeFile(htmlPath, next, 'utf8')
  return true
}

if (isMainModule(import.meta.url)) {
  applyPhaseLegend()
    .then((changed) => console.log(changed ? 'phase legend updated' : 'phase legend already current'))
    .catch((error) => {
      console.error(String(error?.message ?? error))
      process.exit(1)
    })
}
