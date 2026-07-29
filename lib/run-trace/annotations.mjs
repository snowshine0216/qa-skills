// Operator annotations — PURE (pinned by tests/tracePurity.test.mjs).
//
// The one thing on this page a human writes. Everything else in run-trace is
// computed from the run's own record; an annotation is testimony — "this is the
// error", "this artifact is the evidence", "this phase is where it went wrong"
// — and it is the only claim here a reducer could not have made.
//
// S9-minimal deliberately shipped without this (plan decision 2), on the gate
// "annotations are only worth building once something consumes them". That
// decision is reversed on the operator's explicit instruction, and the reversal
// carries its own answer to the gate: the dashboard reads them back inline, and
// `runTrace.mjs annotations` reads them from the CLI, so the store is never
// write-only.
//
// APPEND-ONLY, LIKE THE TRACE ITSELF. There is no edit and no delete. A
// correction is a NEW record carrying the same annotation_id, and a retraction
// is a new record with `retracted: true`. The fold below resolves the log to
// current state; the log keeps every version, because an operator's changed
// mind about what an error was is exactly the kind of thing a later reader
// needs and exactly the kind of thing an in-place edit destroys.
//
// THE TARGET IS COORDINATES, NOT A POINTER. A record names (skill, feature,
// run_id, kind, ref) rather than an index into a rendered list, so an
// annotation written against phase5a's second attempt still finds it after the
// report is regenerated, the phase list is reordered, or a row is filtered out.

// Moves on BREAKING changes only; additive fields do not bump it. The rule,
// and what counts as breaking, is stated once in report.mjs beside
// REPORT_SCHEMA_VERSION.
export const ANNOTATION_SCHEMA_VERSION = 1

/** What an annotation can be attached to. Closed, and pinned by a test. */
export const TARGET_KINDS = Object.freeze(['run', 'phase', 'attempt', 'artifact', 'error', 'llm_call'])

// `note` is the default and the common case. `error` and `blocker` are the two
// an operator is actually filtering for later — "which runs did I mark as
// having a real error" is the question this store exists to answer.
export const SEVERITIES = Object.freeze(['note', 'error', 'blocker'])

// Long enough for a paragraph of reasoning; short enough that the store stays a
// set of annotations rather than a place logs get pasted. Enforced here so the
// limit is one number both the writer and any future reader agree on.
export const MAX_BODY_BYTES = 8000

const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== ''

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/**
 * Pure: every problem with `record`, as human-readable strings. Empty is valid.
 *
 * Returns rather than throws, the same contract validateRecord has, because the
 * only caller that matters is a request handler and its job is to answer 400
 * with the reason rather than to die.
 */
export function validateAnnotation(record) {
  if (!isObject(record)) return [`annotation must be a plain object, got ${typeof record}`]
  const errors = []

  if (record.schema_version !== ANNOTATION_SCHEMA_VERSION) {
    errors.push(`schema_version must be ${ANNOTATION_SCHEMA_VERSION}, got ${JSON.stringify(record.schema_version)}`)
  }
  if (!isNonEmptyString(record.annotation_id)) {
    errors.push(`annotation_id must be a non-empty id, got ${JSON.stringify(record.annotation_id)}`)
  }
  if (!isNonEmptyString(record.created_at)) {
    errors.push(`created_at must be an ISO timestamp, got ${JSON.stringify(record.created_at)}`)
  }
  if (!SEVERITIES.includes(record.severity)) {
    errors.push(`severity must be one of ${SEVERITIES.join('|')}, got ${JSON.stringify(record.severity)}`)
  }

  // A retraction carries no body — there is nothing left to say — so the body
  // is required only of a record that is making a claim.
  if (record.retracted !== true) {
    if (!isNonEmptyString(record.body)) {
      errors.push('body must be non-empty — an annotation with nothing in it is a row that says a row exists')
    } else if (Buffer.byteLength(record.body, 'utf8') > MAX_BODY_BYTES) {
      errors.push(`body is over the ${MAX_BODY_BYTES}-byte limit`)
    }
  }

  errors.push(...validateTarget(record.target))
  return errors
}

function validateTarget(target) {
  if (!isObject(target)) return [`target must be a plain object, got ${typeof target}`]
  const errors = []
  for (const key of ['skill', 'feature', 'run_id']) {
    if (!isNonEmptyString(target[key])) errors.push(`target.${key} must be a non-empty string`)
  }
  if (!TARGET_KINDS.includes(target.kind)) {
    errors.push(`target.kind must be one of ${TARGET_KINDS.join('|')}, got ${JSON.stringify(target.kind)}`)
  }
  // Only a run-level annotation may omit a ref: every other kind names a thing
  // inside the run, and a phase annotation with no phase is unplaceable.
  if (target.kind && target.kind !== 'run' && !isNonEmptyString(target.ref)) {
    errors.push(`target.ref is required for a ${target.kind} annotation — without it the note has nothing to attach to`)
  }
  return errors
}

/** Pure: the stable key an annotation is filed under on the page. */
export const targetKeyOf = (target) => `${target?.kind ?? ''}:${target?.ref ?? ''}`

const rows = (value) => (Array.isArray(value) ? value.filter(isObject) : [])

/**
 * Pure: the append-only log resolved to current state, oldest first.
 *
 * Later records with the same annotation_id supersede earlier ones — that is
 * what makes a correction possible without an in-place edit — and a retracted
 * annotation is dropped from the result while remaining in the log. Records
 * that do not validate are dropped rather than rendered: a half-written last
 * line is the normal shape of a file being appended to while it is read.
 *
 * `revisions` counts how many records produced the surviving one, so a
 * corrected annotation can say it was corrected rather than quietly presenting
 * the newest wording as the only one there ever was.
 */
export function foldAnnotations(records) {
  const byId = new Map()
  for (const record of rows(records)) {
    if (validateAnnotation(record).length > 0) continue
    const seen = byId.get(record.annotation_id)
    byId.set(record.annotation_id, {
      ...record,
      first_created_at: seen?.first_created_at ?? record.created_at,
      revisions: (seen?.revisions ?? 0) + 1,
    })
  }
  return [...byId.values()]
    .filter((record) => record.retracted !== true)
    .sort((left, right) => String(left.first_created_at).localeCompare(String(right.first_created_at)))
}

/**
 * Pure: annotations grouped by their target key, as a null-prototype map.
 *
 * Null-prototype for the same reason buildPhaseErrors uses one: the keys come
 * from a file, and `bucket['__proto__']` on an object literal writes the
 * prototype instead of a key — the next read returns a non-array and every push
 * throws inside a route.
 */
export function annotationsByTarget(records) {
  const byKey = Object.create(null)
  for (const record of foldAnnotations(records)) {
    const key = targetKeyOf(record.target)
    byKey[key] = [...(byKey[key] ?? []), record]
  }
  return byKey
}

/** Pure: the counts a header can state without walking the list again. */
export function annotationTotals(records) {
  const folded = foldAnnotations(records)
  return {
    total: folded.length,
    ...Object.fromEntries(SEVERITIES.map((severity) => [severity, folded.filter((row) => row.severity === severity).length])),
  }
}

/**
 * Pure: a complete annotation record from a caller's partial input.
 *
 * `id` and `createdAt` are PARAMETERS rather than generated here — this module
 * is inside the purity gate, and a module that read the clock or a random
 * source could not be tested by comparing two calls. The edge supplies both.
 */
export function buildAnnotation({ id, createdAt, author, target, severity, body, retracted } = {}) {
  return {
    schema_version: ANNOTATION_SCHEMA_VERSION,
    annotation_id: String(id ?? ''),
    created_at: String(createdAt ?? ''),
    author: isNonEmptyString(author) ? author.trim() : 'unknown',
    target: {
      skill: String(target?.skill ?? ''),
      feature: String(target?.feature ?? ''),
      run_id: String(target?.run_id ?? ''),
      kind: String(target?.kind ?? ''),
      ref: target?.ref === undefined || target?.ref === null ? null : String(target.ref),
      // What the operator was looking at when they wrote it. Carried so a note
      // still reads sensibly after the underlying row is renamed or moved —
      // the ref is how it is FOUND, the label is what it was ABOUT.
      label: isNonEmptyString(target?.label) ? target.label.trim() : null,
    },
    severity: SEVERITIES.includes(severity) ? severity : 'note',
    body: typeof body === 'string' ? body.trim() : '',
    retracted: retracted === true,
  }
}
