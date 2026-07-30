// I/O edge: splice the generated stage legend into the published reference doc,
// between the two markers.
//
// Run it after adding or removing a TRACE_PIPELINE stage, or after editing a note:
//   node skills/qa-browser-test/scripts/lib/docs/applyStageLegend.mjs
//
// The counterpart to qa-plan-orchestrator's applyPhaseLegend.mjs, and it exists
// for the same reason: a doc whose header says "generated" with no command to
// regenerate it is a doc people hand-edit. Idempotent — re-running on an
// already-current doc rewrites the same bytes, so it is safe to run on a whim.
//
// test/docs/stageLegendDoc.test.mjs is what makes FORGETTING to run this a red
// test rather than a slow drift between the module and the published table.
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { LEGEND_START, LEGEND_END, renderStageLegendBlock } from './stageLegend.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const LEGEND_DOC_PATH = resolve(skillRoot, 'reference', 'stage-legend.md')

/**
 * Pure: replace the marker-delimited region of `markdown` with the generated block.
 *
 * Throws when a marker is missing or reversed. A silently un-spliced doc is the
 * exact failure this step exists to prevent, so it must not degrade to a no-op.
 *
 * @param {string} markdown
 * @param {string} [block]
 * @returns {string}
 */
export function spliceStageLegend(markdown, block = renderStageLegendBlock()) {
  const start = markdown.indexOf(LEGEND_START)
  const end = markdown.indexOf(LEGEND_END)
  if (start === -1 || end === -1 || end < start) {
    throw new Error('stage legend markers not found (or out of order) in reference/stage-legend.md')
  }
  return `${markdown.slice(0, start)}${block}${markdown.slice(end + LEGEND_END.length)}`
}

/** Edge: rewrite the doc in place. Returns true when the bytes changed. */
export async function applyStageLegend(docPath = LEGEND_DOC_PATH) {
  const current = await readFile(docPath, 'utf8')
  const next = spliceStageLegend(current)
  if (next === current) return false
  await writeFile(docPath, next, 'utf8')
  return true
}

if (isMainModule(import.meta.url)) {
  applyStageLegend()
    .then((changed) => console.log(changed ? 'stage legend updated' : 'stage legend already current'))
    .catch((error) => {
      console.error(String(error?.message ?? error))
      process.exit(1)
    })
}
