// Per-skill knowledge the shared reducers deliberately do not hold.
//
// `lib/run-trace/*` is skill-agnostic on purpose: each skill owns its own phase
// list, and a run-trace module that named phase4c would have to be edited every
// time a pipeline changed. So the two skill-specific facts the dashboard needs
// live HERE, at the I/O edge, keyed by skill:
//
//   pipeline    PHASE_ORDER x stage id. The RESERVED row set — what makes L2
//               show a phase that never ran instead of silently omitting it.
//               Only needed when no run_report.json is on disk yet; a committed
//               report already carries its stages.
//   phaseNotes  gate id -> { label, note }. The committed Phase-Loop Truth
//               Table, which is drift-guarded against PHASE_ORDER by
//               buildPhaseLegendRows. It is where phase4c's `not_run` gets a
//               REASON — "conditional, exhaustive mode only" — rather than the
//               dashboard inventing one or leaving the row blank.
//
// A skill with no entry still renders: phases are labelled by their stage id
// and a report-less run reports that it has no report, which is the truth.
//
// Nothing here is an LLM client, and nothing here may become one. Every label,
// tag and verdict this tool shows is computed by code.
import { TRACE_PIPELINE } from '../../skills/qa-plan-orchestrator/scripts/lib/workflowState/phasePipeline.mjs'
import { PHASE_LEGEND_NOTES } from '../../skills/qa-plan-orchestrator/scripts/lib/docs/phaseLegendNotes.mjs'

// The legend's notes are HTML fragments — the doc they are spliced into is
// HTML. The dashboard renders every string through textContent, so they are
// flattened once here rather than the page having one innerHTML exception that
// the next field quietly joins.
const stripMarkup = (value) => String(value ?? '')
  .replace(/<[^>]*>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim()

const flattenNotes = (notes) => Object.fromEntries(
  Object.entries(notes).map(([gate, entry]) => [gate, { label: entry.label, note: stripMarkup(entry.note) }]),
)

const REGISTRY = Object.freeze({
  'qa-plan-orchestrator': Object.freeze({
    pipeline: TRACE_PIPELINE,
    phaseNotes: Object.freeze(flattenNotes(PHASE_LEGEND_NOTES)),
  }),
})

const EMPTY = Object.freeze({ pipeline: [], phaseNotes: Object.freeze({}) })

/**
 * The pipeline and phase legend for one skill, or empty defaults. Never throws.
 *
 * Reached through `Object.hasOwn` rather than a bare index so a skill directory
 * literally named `constructor` or `toString` answers EMPTY instead of a
 * function off Object.prototype — the skill name comes from a filesystem walk,
 * and `REGISTRY[skill].pipeline` on a prototype hit throws inside a route.
 */
export function skillProfile(skill) {
  return Object.hasOwn(REGISTRY, String(skill)) ? REGISTRY[skill] : EMPTY
}
