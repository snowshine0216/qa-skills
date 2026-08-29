// Obtain + validate the refine leg's disposition set (spec §5 steps 1-3):
// the qa-refine-diff prompt builder, the load-or-dispatch I/O, and the
// JSON-schema shape validator that runs BEFORE applyRefine (scenarioOps/
// applyRefine.mjs) ever sees the file — a malformed diff-agent output fails
// loudly here (REFINE_DISPOSITIONS_INVALID) with the baseline untouched,
// rather than failing deep inside the apply loop. Moved verbatim out of
// refine.mjs (batch-7, step 6: disposition validation).
import { readFile } from 'node:fs/promises'
import { isSameTitleSupersede } from '../scenarioOps/scenarioBlockEngine.mjs'

// The known disposition vocabulary — shared with applyRefine's own internal
// guard (lib/refine/applyRefine.mjs's validateDispositions), which is
// deliberately permissive/fallback-friendly for its own already-tested direct
// callers while this shape validator stays the STRICTER, earlier-run gate.
export const KNOWN_DISPOSITIONS = new Set(['add', 'merge-into', 'supersede', 'no-change'])

// Binding handoff item 1: JSON-schema validation for refine_dispositions.json
// — shape + vocabulary + category/subcategory presence on `add` rows.
export function validateRefineDispositionsShape(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.dispositions)) {
    return { ok: false, errors: ['refine_dispositions.json must be an object with a "dispositions" array'] }
  }
  const errors = json.dispositions.flatMap((d, i) => validateDispositionRowShape(d, i))
  return { ok: errors.length === 0, errors }
}

function validateDispositionRowShape(d, i) {
  const where = `dispositions[${i}]`
  if (!d || typeof d !== 'object') return [`${where} must be an object`]
  const errors = []
  if (!String(d.scenario_title || '').trim()) errors.push(`${where}.scenario_title is required`)
  if (!KNOWN_DISPOSITIONS.has(d.disposition)) errors.push(`${where}.disposition "${d.disposition}" is not one of add|merge-into|supersede|no-change`)
  if (!String(d.reason || '').trim()) errors.push(`${where}.reason is required`)
  for (const [field, value] of Object.entries(d)) {
    if (typeof value === 'string' && /[\r\n]/.test(value)) errors.push(`${where}.${field} must not contain line breaks`)
  }
  if ((d.disposition === 'merge-into' || d.disposition === 'supersede') && !String(d.target_title || '').trim()) {
    errors.push(`${where}.target_title is required for disposition "${d.disposition}"`)
  }
  if (d.disposition === 'add') {
    if (!String(d.category || '').trim()) errors.push(`${where}.category is required for disposition "add"`)
    if (!String(d.subcategory || '').trim()) errors.push(`${where}.subcategory is required for disposition "add"`)
  }
  if (d.disposition === 'add' || isSameTitleSupersede(d)) {
    errors.push(...validateStepsShape(d, where))
  }
  return errors
}

function validateStepsShape(d, where) {
  if (!Array.isArray(d.steps) || d.steps.length === 0) {
    return [`${where}.steps must contain at least one { action, expected } entry for disposition "${d.disposition}"`]
  }
  return d.steps.flatMap((step, stepIndex) => {
    if (!step || typeof step !== 'object' || !String(step.action || '').trim() || !String(step.expected || '').trim()) {
      return [`${where}.steps[${stepIndex}] must contain non-empty action and expected values`]
    }
    if (/[\r\n]/.test(step.action) || /[\r\n]/.test(step.expected)) {
      return [`${where}.steps[${stepIndex}] action and expected must not contain line breaks`]
    }
    return []
  })
}

// Pure: the spine-input annotation, keyed off the ACTUAL refresh outcome for this round
// (resolveRefineSpine's status — 'refreshed' | 'stale' | 'absent'). Mirrors the three cases
// the qa-refine-diff role doc (.claude/agents/qa-refine-diff.agent.md, 8cb01cb3) documents:
// re-resolved this round, kept as the existing (possibly stale) spine because the resolver
// output was missing/invalid, or never existed at all (nothing to point the agent at).
function spineAnnotation(spineStatus) {
  if (spineStatus === 'refreshed') return "re-resolved against this round's new evidence"
  return 'EXISTING spine — NOT re-resolved this round; may lag the new evidence'
}

// Pure: prompt for the qa-refine-diff agent (spec §5 step 3). Points the agent at the
// baseline and the current evidence locations; the disposition schema/rules live in
// the agent's own role definition (mirrors buildSpineResolverPrompt's minimalism).
// `spineStatus` ('refreshed' | 'stale' | 'absent', from resolveRefineSpine's outcome this
// round) drives the spine-input line's annotation — omitted entirely when 'absent' (no
// coverage_spine.json exists for this run, so there is nothing at spinePath to point at).
export function buildRefineDiffPrompt({ featureId, finalPath, contextDir, spinePath, dispositionsPath, spineStatus }) {
  const spineLine = spineStatus === 'absent' ? [] : [`  - ${spinePath} (${spineAnnotation(spineStatus)})`]
  return [
    `Diff the hand-edited baseline for ${featureId} against newly-arrived evidence and emit refine dispositions.`,
    '',
    'Baseline (respect hand-edits, never rebuild from drafts):',
    `  - ${finalPath}`,
    '',
    'New/changed evidence to compare against:',
    `  - ${contextDir} (operator supplements, late Figma captures)`,
    ...spineLine,
    '',
    `Write refine_dispositions.json (the schema is in your role definition) to: ${dispositionsPath}`,
  ].join('\n')
}

// I/O: loads refine_dispositions.json. ENOENT -> null (dispatch needed). Malformed
// JSON -> throws a clear, path-named error (the phase4.5 sign-off pattern —
// loadExistingAuditOrThrow) rather than silently re-dispatching over a corrupt,
// operator-visible file.
export async function loadExistingDispositionsOrThrow(dispositionsPath) {
  let raw
  try {
    raw = await readFile(dispositionsPath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(`REFINE_DISPOSITIONS_MALFORMED: ${dispositionsPath} is not valid JSON: ${err.message}. Delete or repair the file, then re-run with --resume.`)
  }
}
