// Pure: bounded partitioning of a v2 coverage_execution_manifest's browser
// units into family-local shards, and assembly of the canonical global
// unit_order back out of a set of shard texts. No fs/path imports — I/O
// (reading/writing test_progress/manifest.json + shards/*.md) is Task 12's
// concern; this module only computes the partition and glues text together.
//
// Family-local shard ids reuse `platformOf(surface)` (matrixExpansion.mjs)
// per plan-shared-context.md — "do not create a second surface-family
// taxonomy" — lowercased to match the approved on-disk shape
// (`library-01.md`, `biweb-01.md`, `webstation-01.md`).
//
// Policy (progressPolicy.mjs): at most `max_units_per_shard` units per
// shard; a unit whose bytes would push a shard's running total past
// `target_scaffold_bytes` starts a new shard instead (a unit is atomic —
// never split across shards); no unit may exceed
// `hard_scaffold_ceiling_bytes` alone (that unit could never fit any
// compliant shard) — throws PROGRESS_UNIT_TOO_LARGE.
//
// The manifest's own `execution_units` order is the canonical global
// `unit_order` — real manifests interleave families per scenario (a
// scenario's `Applies to:` matrix expands to units across several
// surfaces), so `unit_order` is deliberately NOT grouped by family the way
// physical shards are. assembleProgress reconstructs `unit_order` by
// extracting blocks by anchor and re-sequencing them — it never concatenates
// whole shard files in their physical (family-grouped) order.

import { platformOf } from '../test-plan/matrixExpansion.mjs'
import { progressError } from './progressErrors.mjs'
import { extractUnitBlocks, validateUnitBlock, PROGRESS_FRAGMENT_DUPLICATE_ANCHOR } from './progressFragment.mjs'
import { DEFAULT_PROGRESS_POLICY } from './progressPolicy.mjs'

export const PROGRESS_UNIT_TOO_LARGE = 'PROGRESS_UNIT_TOO_LARGE'
export const PROGRESS_UNIT_MISSING_FROM_SHARDS = 'PROGRESS_UNIT_MISSING_FROM_SHARDS'

function byteLength(text) {
  return Buffer.byteLength(text, 'utf8')
}

function shardId(family, sequence) {
  return `${family.toLowerCase()}-${String(sequence).padStart(2, '0')}`
}

// Pure: render every browser unit once, measuring its scaffold bytes and
// rejecting any single unit that could never fit in a compliant shard.
function renderUnits(units, manifest, renderScaffold, policy) {
  return units.map((unit) => {
    const text = renderScaffold(unit, manifest)
    const bytes = byteLength(text)
    if (bytes > policy.hard_scaffold_ceiling_bytes) {
      throw progressError(
        PROGRESS_UNIT_TOO_LARGE,
        `unit "${unit.id}" rendered scaffold (${bytes} bytes) exceeds the hard scaffold ceiling ` +
          `(${policy.hard_scaffold_ceiling_bytes} bytes) and cannot be placed in any shard`,
        { unitId: unit.id, bytes, hardCeilingBytes: policy.hard_scaffold_ceiling_bytes },
      )
    }
    return { unit, text, bytes, family: platformOf(unit.surface) }
  })
}

// Pure: group already-rendered entries by family, preserving first-seen
// family order and each family's internal (global) order.
function groupByFamily(rendered) {
  const byFamily = new Map()
  for (const entry of rendered) {
    const existing = byFamily.get(entry.family) || []
    byFamily.set(entry.family, [...existing, entry])
  }
  return byFamily
}

// Pure: pack one family's entries into shards — a new shard starts whenever
// adding the next entry would exceed the unit-count cap or push the running
// byte total past the target (never mid-unit; a unit is always atomic).
function packFamilyShards(family, entries, policy) {
  const groups = []
  let current = []
  let currentBytes = 0

  for (const entry of entries) {
    const overCount = current.length >= policy.max_units_per_shard
    const overTarget = current.length > 0 && currentBytes + entry.bytes > policy.target_scaffold_bytes
    if (current.length > 0 && (overCount || overTarget)) {
      groups.push(current)
      current = []
      currentBytes = 0
    }
    current = [...current, entry]
    currentBytes += entry.bytes
  }
  if (current.length > 0) groups.push(current)

  return groups.map((group, index) => {
    const text = group.map((entry) => entry.text).join('\n')
    return {
      id: shardId(family, index + 1),
      family,
      unitIds: group.map((entry) => entry.unit.id),
      text,
      bytes: byteLength(text),
    }
  })
}

/**
 * Pure: partition every `kind: 'browser'` unit in `manifest.execution_units`
 * into bounded, family-local shards. `renderScaffold(unit, manifest)` is a
 * caller-supplied pure function that renders one unit's fragment text (e.g.
 * testPlanBuilder.mjs's formatUnitSection shape) — this module never parses
 * or re-renders planner prose itself, it only measures and groups whatever
 * `renderScaffold` produces.
 *
 * @returns {{ unitOrder: string[], policy: object, shards: Array<{ id: string, family: string, unitIds: string[], text: string, bytes: number }> }}
 */
export function partitionProgressUnits(manifest, renderScaffold, policy = DEFAULT_PROGRESS_POLICY) {
  const units = (manifest.execution_units || []).filter((u) => u.kind === 'browser')
  const unitOrder = units.map((u) => u.id)

  const rendered = renderUnits(units, manifest, renderScaffold, policy)
  const byFamily = groupByFamily(rendered)
  const shards = [...byFamily.entries()].flatMap(([family, entries]) => packFamilyShards(family, entries, policy))

  return { unitOrder, policy: { ...policy }, shards }
}

// Pure: index every unit block found across `shardTexts` by anchor id.
// `shardTexts` may be raw shard-file strings or shard descriptor objects
// carrying a `.text` field (partitionProgressUnits' own `shards` entries) —
// accepting both lets a caller pass partitionProgressUnits' output straight
// through without an intermediate mapping step.
function buildUnitIndex(shardTexts) {
  const index = new Map()
  for (const shardText of shardTexts || []) {
    const text = typeof shardText === 'string' ? shardText : shardText.text
    for (const block of extractUnitBlocks(text)) {
      if (index.has(block.id)) {
        throw progressError(
          PROGRESS_FRAGMENT_DUPLICATE_ANCHOR,
          `unit "${block.id}" appears in more than one shard`,
          { unitId: block.id },
        )
      }
      index.set(block.id, block.text)
    }
  }
  return index
}

function trimTrailingLf(text) {
  return typeof text === 'string' ? text.replace(/\n+$/, '') : ''
}

/**
 * Pure: reassemble the canonical global sequence from a set of shard texts.
 * Indexes every raw block by its `<!-- unit: id -->` anchor
 * (`extractUnitBlocks`), then emits them in `unitOrder` — independent of
 * which physical shard each block came from and never a bulk concatenation
 * of whole shard files. Throws `PROGRESS_UNIT_MISSING_FROM_SHARDS` if
 * `unitOrder` names a unit no shard actually contains.
 *
 * @returns {string}
 */
export function assembleProgress({ headerText, unitOrder, shardTexts, summary }) {
  const index = buildUnitIndex(shardTexts)

  const body = (unitOrder || []).map((id) => {
    const blockText = index.get(id)
    if (blockText === undefined) {
      throw progressError(
        PROGRESS_UNIT_MISSING_FROM_SHARDS,
        `unit "${id}" is listed in unit_order but was not found in any shard text`,
        { unitId: id },
      )
    }
    validateUnitBlock(blockText, id)
    return blockText
  })

  const headerBlock = headerText ? `${trimTrailingLf(headerText)}\n\n` : ''
  const summaryBlock = summary ? `${trimTrailingLf(summary)}\n\n` : ''

  // Normalize to EXACTLY one trailing LF: each block already ends with its
  // own LF (fragment grammar), so appending an unconditional template LF
  // would emit a double trailing LF — destabilizing derived-snapshot digests
  // (Task 10 review Minor, fixed at source for Task 12's assembled reads).
  return `${headerBlock}${summaryBlock}${body.join('\n')}`.replace(/\n*$/, '\n')
}
