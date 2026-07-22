// Pure: actor-owned edit validation for coverage-contract v2 progress fragments
// (plan-shared-context.md Global Constraints — "Progress field ownership is
// enforced: manifest owns identity/title/depth/fixture/dependencies/check text;
// planner owns Setup text and allowed Notes; runtime owns statuses and checkbox
// glyphs; summaries and aggregate snapshots are derived"). No fs/path imports —
// this module only compares two in-memory markdown texts.
//
// `validateProgressEdit` does NOT re-implement Task 10's fragment grammar: it
// reuses progress-tracking/progressFragment.mjs's extractUnitBlocks to split
// `before`/`after` into per-unit blocks (which throws a PROGRESS_FRAGMENT_*
// error on malformed input — that propagates here unchanged, it is not caught
// and turned into a violation). What THIS module adds is the actor-permission
// layer on top of already-well-formed blocks: which of the well-formed diffs an
// actor is allowed to have made.
//
// Field-value diffing deliberately does NOT reuse parseTestProgress.mjs's fully
// decomposed Checks parsing (`{check_id, status, done}` — it drops the
// dimension/value/fixture prose entirely), because "check text changed" needs
// byte-level fidelity on everything except the checkbox glyph. Instead this
// module keeps its own minimal `**Key:**` section splitter, scoped to exactly
// the fields renderUnitScaffold produces. This mirrors coverageValidator.mjs's
// own documented choice to recompute its expectations independently rather than
// import a shared renderer/parser — an edit-policy bug and a parser bug must
// never be able to silently cancel out.
//
// Task 17 obligation 2: "planner owns Setup text" and "runtime owns ...
// checkbox glyphs" are two SEPARATE grants over the same Setup section, not
// one actor owning the field whole — setupViolations below enforces that
// split with a glyph-normalized comparison (mirroring checksViolations'
// existing manifest-text/runtime-glyph split for Checks), so a runtime step
// TICK on a Setup box may flow through mutateProgressUnit without runtime
// ever gaining authority over Setup's instructional TEXT. The actual
// guarantee on the planner side is narrower than "can never flip a glyph":
// a planner Setup-text rewrite may still touch a ticked line's glyph as an
// incidental part of the edit (e.g. relabeling one non-pending glyph as
// another), but it may never REVERT a previously non-pending (ticked/failed/
// blocked) box back to pending — setupViolations enforces this with a
// count-based check (the non-pending glyph count may grow or stay level
// across a planner edit, never shrink), not a full positional reconciliation.

import { extractUnitBlocks } from './progressFragment.mjs'

const ACTORS = new Set(['planner', 'runtime', 'migration'])

// `**Key:**` fields that neither planner nor runtime may ever alter — manifest
// identity per plan-shared-context.md. Title is checked separately (it lives in
// the H3 header line, not a `**Key:**` field).
const IMMUTABLE_SECTIONS = [
  { key: 'Coverage depth', kind: 'coverage_depth_changed' },
  { key: 'Fixture', kind: 'fixture_changed' },
  { key: 'Depends on', kind: 'dependency_changed' },
]

const HEADER_LINE_RE = /^### \S+ — (.+)$/
const SECTION_LINE_RE = /^\*\*([^*]+):\*\*\s*(.*)$/
// Matches one Checks line up to (and including) its checkbox glyph, capturing
// the glyph separately so it can be normalized away for a "check text unchanged"
// comparison without touching anything else on the line.
const CHECK_GLYPH_RE = /^(\s*-\s*\[)(.)(\].*)$/
// Same idea as CHECK_GLYPH_RE, scoped to Setup's NUMBERED-list checkbox shape
// (`1. [ ] ...`, renderUnitScaffold's placeholder step) instead of Checks'
// bulleted one (`- [ ] ...`) — the two sections use different list markers.
const SETUP_GLYPH_RE = /^(\s*\d+\.\s*\[)(.)(\].*)$/

// Pure: split one already-well-formed unit block (anchor + H3 header on lines
// 0-1, per progressFragment.mjs's grammar) into { title, sections }, where
// `sections` maps each `**Key:**` label to its raw (untrimmed-per-line, but
// leading/trailing-blank-trimmed) body text. Deliberately minimal — no fence
// awareness, no nested `**Key:**` detection — this only ever parses our own
// renderUnitScaffold-shaped output, never arbitrary hand-authored markdown.
function splitUnitSections(unitText) {
  const lines = unitText.split('\n')
  const headerMatch = HEADER_LINE_RE.exec(lines[1] || '')
  const title = headerMatch ? headerMatch[1] : null

  const sections = {}
  let current = null
  let buf = []
  const flush = () => {
    if (current !== null) sections[current] = buf.join('\n').trim()
    current = null
    buf = []
  }
  for (let i = 2; i < lines.length; i += 1) {
    const line = lines[i]
    const match = SECTION_LINE_RE.exec(line)
    if (match) {
      flush()
      current = match[1].trim()
      buf = match[2] ? [match[2]] : []
    } else if (current !== null) {
      buf.push(line)
    }
  }
  flush()
  return { title, sections }
}

// Pure: normalize every Checks line's checkbox glyph to a fixed placeholder so
// two Checks blocks that differ ONLY in glyphs compare equal.
function normalizeCheckGlyphs(checksText) {
  return checksText
    .split('\n')
    .map((line) => {
      const match = CHECK_GLYPH_RE.exec(line)
      return match ? `${match[1]}·${match[3]}` : line
    })
    .join('\n')
}

// Pure: same normalization as normalizeCheckGlyphs, for Setup's numbered-list
// checkbox shape.
function normalizeSetupGlyphs(setupText) {
  return setupText
    .split('\n')
    .map((line) => {
      const match = SETUP_GLYPH_RE.exec(line)
      return match ? `${match[1]}·${match[3]}` : line
    })
    .join('\n')
}

// Pure: how many Setup step lines carry a NON-pending glyph (anything but a
// bare space — ticked `x`, failed `!`, blocked `~`). Used to detect a planner
// text edit that reverts a runtime-authored glyph back to pending as a side
// effect (Task 17 obligation-2 post-review fix) — see setupViolations.
function countNonPendingSetupGlyphs(setupText) {
  return setupText
    .split('\n')
    .reduce((count, line) => {
      const match = SETUP_GLYPH_RE.exec(line)
      return match && match[2] !== ' ' ? count + 1 : count
    }, 0)
}

// Pure: violations for the Checks section — check TEXT (everything but the
// glyph) must never change for either actor; the glyph itself may change only
// for `runtime`.
function checksViolations(unitId, before, after, actor) {
  const beforeChecks = before.sections.Checks || ''
  const afterChecks = after.sections.Checks || ''
  if (beforeChecks === afterChecks) return []
  if (normalizeCheckGlyphs(beforeChecks) !== normalizeCheckGlyphs(afterChecks)) {
    return [{ kind: 'check_text_changed', detail: { unit_id: unitId } }]
  }
  return actor === 'runtime' ? [] : [{ kind: 'unauthorized_checkbox_change', detail: { unit_id: unitId, actor } }]
}

// Pure: violations for a single-line/whole-block field that one actor owns
// entirely (Status for runtime, Notes for planner) — any diff at all is fine
// for the owning actor, and a violation of the given `kind` otherwise.
function ownedFieldViolation(unitId, before, after, key, ownerActor, actor, kind) {
  const beforeValue = before.sections[key] || ''
  const afterValue = after.sections[key] || ''
  if (beforeValue === afterValue) return []
  return actor === ownerActor ? [] : [{ kind, detail: { unit_id: unitId, actor, field: key } }]
}

// Pure: violations for the Setup section (Task 17 obligation 2). Unlike Status/
// Notes, Setup's TEXT and its checkbox GLYPHS have two DIFFERENT, mutually
// exclusive owners — the same split checksViolations already enforces for
// Checks (manifest-owned text / runtime-owned glyph), just with `planner` in
// place of "manifest" as the text owner: plan-shared-context.md assigns
// "planner owns Setup text" and "runtime owns ... checkbox glyphs" as two
// separate grants, not one actor owning the whole field. So:
//   - TEXT differs (glyph-normalized comparison unequal) → only `planner` may
//     make that edit, exactly like ownedFieldViolation's old any-diff rule —
//     EXCEPT a planner edit may never, as a side effect of rewriting text,
//     REVERT a previously non-pending (ticked/failed/blocked) box back to
//     `[ ]`: the non-pending glyph count must never shrink across a planner
//     edit (it may grow — new pending steps added — or stay level, but never
//     shrink). This is a count-based guarantee, not a full positional diff:
//     a planner rewrite is still free to relabel one non-pending glyph as a
//     different non-pending glyph, add/remove/reorder steps, etc., as long
//     as no previously-ticked box is silently un-ticked.
//   - Only the GLYPH differs (text is glyph-normalize-equal) → only `runtime`
//     may make that edit; a planner-authored PURE glyph flip is rejected even
//     though planner owns the section's surrounding text, mirroring
//     checksViolations' own glyph-vs-text split.
function setupViolations(unitId, before, after, actor) {
  const beforeSetup = before.sections.Setup || ''
  const afterSetup = after.sections.Setup || ''
  if (beforeSetup === afterSetup) return []
  if (normalizeSetupGlyphs(beforeSetup) !== normalizeSetupGlyphs(afterSetup)) {
    if (actor !== 'planner') {
      return [{ kind: 'unauthorized_setup_change', detail: { unit_id: unitId, actor } }]
    }
    if (countNonPendingSetupGlyphs(afterSetup) < countNonPendingSetupGlyphs(beforeSetup)) {
      return [{ kind: 'setup_glyph_reverted', detail: { unit_id: unitId, actor } }]
    }
    return []
  }
  return actor === 'runtime' ? [] : [{ kind: 'unauthorized_setup_glyph_change', detail: { unit_id: unitId, actor } }]
}

// Pure: the full actor-ownership diff for one in-scope unit whose raw text
// changed. `migration` is exempt from every field-level check here — it may
// carry forward legacy values that differ from a freshly-rendered default, as
// long as the block itself parsed as structurally well-formed (guaranteed by
// extractUnitBlocks already having accepted it).
function compareUnit(unitId, beforeText, afterText, actor) {
  if (beforeText === afterText || actor === 'migration') return []

  const before = splitUnitSections(beforeText)
  const after = splitUnitSections(afterText)
  const violations = []

  if (before.title !== after.title) {
    violations.push({ kind: 'title_changed', detail: { unit_id: unitId } })
  }
  for (const { key, kind } of IMMUTABLE_SECTIONS) {
    if ((before.sections[key] || '') !== (after.sections[key] || '')) {
      violations.push({ kind, detail: { unit_id: unitId, field: key } })
    }
  }
  violations.push(...checksViolations(unitId, before, after, actor))
  violations.push(...ownedFieldViolation(unitId, before, after, 'Status', 'runtime', actor, 'unauthorized_status_change'))
  violations.push(...setupViolations(unitId, before, after, actor))
  violations.push(...ownedFieldViolation(unitId, before, after, 'Notes', 'planner', actor, 'unauthorized_notes_change'))

  return violations
}

// Pure: violations for the top-level unit set/order — every actor (including
// migration) must preserve which units exist and their sequence; adding,
// removing, or reordering units is never an edit-time concern, only a
// manifest-driven layout one (progressLayout.mjs).
function structuralViolations(beforeOrder, afterOrder) {
  const beforeSet = new Set(beforeOrder)
  const afterSet = new Set(afterOrder)
  const setChanged = beforeOrder.length !== afterOrder.length
    || beforeOrder.some((id) => !afterSet.has(id))
    || afterOrder.some((id) => !beforeSet.has(id))
  if (setChanged) return [{ kind: 'unit_set_changed', detail: {} }]

  const orderChanged = beforeOrder.some((id, i) => id !== afterOrder[i])
  return orderChanged ? [{ kind: 'unit_order_changed', detail: {} }] : []
}

/**
 * Pure: validate an edit against `before`/`after` progress fragment text (one
 * or more `<!-- unit: id -->` blocks — a shard or a single unit's own text) for
 * one of the three actors plan-shared-context.md defines. Never throws for an
 * actor-permission violation (returns `{ ok: false, violations }` instead, same
 * convention as coverage-contract/coverageValidator.mjs's validateProjection);
 * DOES let a Task 10 fragment-grammar error (malformed `before`/`after` text)
 * propagate as a thrown error — that is a structural defect in the input, not
 * an actor-permission finding.
 *
 * @param {{ before: string, after: string, actor: 'planner'|'runtime'|'migration', allowedUnitIds: string[] }} args
 * @returns {{ ok: boolean, violations: Array<{ kind: string, detail: object }> }}
 */
export function validateProgressEdit({ before, after, actor, allowedUnitIds }) {
  if (!ACTORS.has(actor)) {
    return { ok: false, violations: [{ kind: 'unknown_actor', detail: { actor } }] }
  }

  const allowedSet = new Set(allowedUnitIds || [])
  const beforeBlocks = extractUnitBlocks(before || '')
  const afterBlocks = extractUnitBlocks(after || '')
  const beforeOrder = beforeBlocks.map((b) => b.id)
  const afterOrder = afterBlocks.map((b) => b.id)

  const violations = [...structuralViolations(beforeOrder, afterOrder)]

  const beforeById = new Map(beforeBlocks.map((b) => [b.id, b.text]))
  const afterById = new Map(afterBlocks.map((b) => [b.id, b.text]))
  const allIds = new Set([...beforeById.keys(), ...afterById.keys()])

  for (const id of allIds) {
    const beforeText = beforeById.get(id)
    const afterText = afterById.get(id)
    if (beforeText === undefined || afterText === undefined) continue // covered by unit_set_changed above

    if (!allowedSet.has(id)) {
      if (beforeText !== afterText) {
        violations.push({ kind: 'unauthorized_unit_change', detail: { unit_id: id } })
      }
      continue
    }

    violations.push(...compareUnit(id, beforeText, afterText, actor))
  }

  return { ok: violations.length === 0, violations }
}
