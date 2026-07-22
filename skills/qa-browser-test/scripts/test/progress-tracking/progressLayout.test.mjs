// Pure layout tests for progressLayout.mjs — bounded partitioning of a v2
// coverage_execution_manifest's browser units into family-local shards, and
// assembly of the canonical global unit_order back out of those shards. See
// plan-shared-context.md: "at most 40 units per shard; target scaffold size
// 24 KiB; hard scaffold ceiling 32 KiB" and "manifest.json stores a canonical
// global unit_order independently of physical shard order... Assembly
// extracts blocks by `<!-- unit: id -->` and emits them by unit_order; it
// never concatenates whole shard files."

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { partitionProgressUnits, assembleProgress, PROGRESS_UNIT_TOO_LARGE } from '../../lib/progress-tracking/progressLayout.mjs'
import { extractUnitBlocks } from '../../lib/progress-tracking/progressFragment.mjs'
import { DEFAULT_PROGRESS_POLICY, TARGET_SCAFFOLD_BYTES, HARD_SCAFFOLD_CEILING_BYTES, MAX_UNITS_PER_SHARD } from '../../lib/progress-tracking/progressPolicy.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const FIXTURE_PATH = join(SCRIPT_DIR, '..', 'fixtures', 'progress-sharding', 'large-v2-manifest.json')
const LARGE_MANIFEST = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))

function throwsWith(fn) {
  try {
    fn()
    return null
  } catch (err) {
    return err
  }
}

// A realistic, grammar-valid per-unit renderer — mirrors the shape
// testPlanBuilder.mjs's formatUnitSection produces (Task 11 will extract that
// renderer; this is a local equivalent so this task stays independent of it).
function realisticRenderScaffold(unit, manifest) {
  const check = (manifest.checks || []).find((c) => c.unit_id === unit.id)
  const fixtureLine = check ? check.fixture_name : '(none)'
  const checkLine = check ? `- [ ] \`${check.check_id}\` ${check.dimension} = ${check.value}` : '(none)'
  return `<!-- unit: ${unit.id} -->
### ${unit.id} — ${unit.source_scenario_id} (${unit.surface}/${unit.mode})
**Status:** ⏳ Pending
**Coverage depth:** ${unit.coverage_depth}
**Fixture:** ${fixtureLine}

**Setup:**
1. [ ] Navigate to the fixture and prepare for checks.

**Checks:**
${checkLine}
`
}

// A tightly controlled renderer for the ceiling tests — every unit id maps to
// an exact byte count via `sizes`, regardless of manifest content.
function fixedSizeRenderScaffold(sizes) {
  return (unit) => {
    const bytes = sizes[unit.id]
    const header = `<!-- unit: ${unit.id} -->\n### ${unit.id} — pad (Library/view)\n`
    const headerBytes = Buffer.byteLength(header, 'utf8')
    const padLength = Math.max(0, bytes - headerBytes - 1) // -1 reserves the final \n
    return `${header}${'x'.repeat(padLength)}\n`
  }
}

function browserManifest(units) {
  return {
    coverage_contract_version: 2,
    source_scenarios: units.map((u) => ({ id: u.source_scenario_id, title: u.source_scenario_id, priority: 'P2' })),
    execution_units: units,
    checks: [],
    fixture_groups: [],
    dependencies: [],
    expected_counts: { source_scenarios: units.length, browser_units: units.length, unsupported_units: 0, master_units: units.length, secondary_units: 0, checks: 0 },
    warnings: [],
    env_build_identity: null,
    content_hash: null,
  }
}

function libraryUnit(n) {
  const id = `scenario-${String(n).padStart(3, '0')}--Library-Dashboard--view`
  return { id, source_scenario_id: `scenario-${String(n).padStart(3, '0')}`, surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' }
}

describe('partitionProgressUnits — family-local shard ids', () => {
  const result = partitionProgressUnits(LARGE_MANIFEST, realisticRenderScaffold, DEFAULT_PROGRESS_POLICY)

  it('uses platformOf(surface)-derived, lowercased family-local shard ids (library-01, biweb-01, webstation-01)', () => {
    const ids = result.shards.map((s) => s.id)
    expect(ids).toContain('library-01')
    expect(ids).toContain('library-02')
    expect(ids).toContain('biweb-01')
    expect(ids).toContain('webstation-01')
    for (const id of ids) expect(id).toMatch(/^(library|biweb|webstation)-\d{2}$/)
  })

  it('every shard descriptor records its family via platformOf, never a second taxonomy', () => {
    for (const shard of result.shards) {
      expect(['Library', 'BIWeb', 'Webstation']).toContain(shard.family)
      expect(shard.id.startsWith(shard.family.toLowerCase())).toBe(true)
    }
  })
})

describe('partitionProgressUnits — dual unit/byte bounds on the large fixture', () => {
  const result = partitionProgressUnits(LARGE_MANIFEST, realisticRenderScaffold, DEFAULT_PROGRESS_POLICY)
  const libraryShards = result.shards.filter((s) => s.family === 'Library')
  const biwebShards = result.shards.filter((s) => s.family === 'BIWeb')
  const webstationShards = result.shards.filter((s) => s.family === 'Webstation')

  it('splits the 45-unit Library family into multiple shards (the 40-unit cap forces it)', () => {
    expect(libraryShards.length).toBeGreaterThan(1)
    for (const shard of libraryShards) expect(shard.unitIds.length).toBeLessThanOrEqual(MAX_UNITS_PER_SHARD)
  })

  it('no single shard ever exceeds the 40-unit cap', () => {
    for (const shard of result.shards) expect(shard.unitIds.length).toBeLessThanOrEqual(40)
  })

  it('small families (BIWeb, Webstation) stay in one shard each', () => {
    expect(biwebShards).toHaveLength(1)
    expect(webstationShards).toHaveLength(1)
  })

  it('no shard scaffold exceeds the hard 32 KiB ceiling', () => {
    for (const shard of result.shards) expect(shard.bytes).toBeLessThanOrEqual(HARD_SCAFFOLD_CEILING_BYTES)
  })
})

describe('partitionProgressUnits — canonical global unit_order vs physical shard order', () => {
  const result = partitionProgressUnits(LARGE_MANIFEST, realisticRenderScaffold, DEFAULT_PROGRESS_POLICY)
  const expectedBrowserIds = LARGE_MANIFEST.execution_units.filter((u) => u.kind === 'browser').map((u) => u.id)

  it('unit_order is the manifest\'s original browser-unit order, interleaved across families', () => {
    expect(result.unitOrder).toEqual(expectedBrowserIds)
  })

  it('unit_order is NOT grouped by family (it differs from a family-grouped concatenation)', () => {
    const familyGrouped = result.shards.flatMap((s) => s.unitIds)
    expect(result.unitOrder).not.toEqual(familyGrouped)
  })

  it('every shard\'s unitIds is an order-preserving subsequence of unit_order', () => {
    for (const shard of result.shards) {
      const positions = shard.unitIds.map((id) => result.unitOrder.indexOf(id))
      const sorted = [...positions].sort((a, b) => a - b)
      expect(positions).toEqual(sorted)
      expect(positions.every((p) => p >= 0)).toBe(true)
    }
  })

  it('exact-once membership: every unit_order id appears in exactly one shard', () => {
    const membershipCount = new Map(result.unitOrder.map((id) => [id, 0]))
    for (const shard of result.shards) {
      for (const id of shard.unitIds) membershipCount.set(id, (membershipCount.get(id) || 0) + 1)
    }
    for (const id of result.unitOrder) expect(membershipCount.get(id)).toBe(1)
    expect(result.shards.flatMap((s) => s.unitIds)).toHaveLength(result.unitOrder.length)
  })
})

describe('partitionProgressUnits — stable policy fields', () => {
  it('DEFAULT_PROGRESS_POLICY matches the plan-shared-context policy (40 / 24 KiB / 32 KiB)', () => {
    expect(DEFAULT_PROGRESS_POLICY).toEqual({
      max_units_per_shard: 40,
      target_scaffold_bytes: 24576,
      hard_scaffold_ceiling_bytes: 32768,
    })
    expect(TARGET_SCAFFOLD_BYTES).toBe(24576)
    expect(HARD_SCAFFOLD_CEILING_BYTES).toBe(32768)
  })

  it('echoes back the exact policy it was given, unmutated', () => {
    const customPolicy = { max_units_per_shard: 5, target_scaffold_bytes: 1000, hard_scaffold_ceiling_bytes: 2000 }
    const frozenSnapshot = { ...customPolicy }
    const units = Array.from({ length: 3 }, (_, i) => libraryUnit(i + 1))
    const result = partitionProgressUnits(browserManifest(units), fixedSizeRenderScaffold(Object.fromEntries(units.map((u) => [u.id, 50]))), customPolicy)
    expect(result.policy).toEqual(frozenSnapshot)
    expect(customPolicy).toEqual(frozenSnapshot)
  })
})

describe('partitionProgressUnits — ceiling: unit count', () => {
  it('a 41st small unit starts a new shard', () => {
    const units = Array.from({ length: 41 }, (_, i) => libraryUnit(i + 1))
    const sizes = Object.fromEntries(units.map((u) => [u.id, 50])) // 41 * 50 = 2050 bytes, far under target
    const result = partitionProgressUnits(browserManifest(units), fixedSizeRenderScaffold(sizes), DEFAULT_PROGRESS_POLICY)
    expect(result.shards).toHaveLength(2)
    expect(result.shards[0].unitIds).toHaveLength(40)
    expect(result.shards[1].unitIds).toHaveLength(1)
  })
})

describe('partitionProgressUnits — ceiling: byte target', () => {
  it('a unit whose bytes would cross the 24 KiB target starts a new shard', () => {
    const units = [libraryUnit(1), libraryUnit(2), libraryUnit(3)]
    // unit1 + unit2 = 20000 (under 24576 target); + unit3 (10000) = 30000 (over) -> unit3 must start a new shard.
    const sizes = { [units[0].id]: 10000, [units[1].id]: 10000, [units[2].id]: 10000 }
    const result = partitionProgressUnits(browserManifest(units), fixedSizeRenderScaffold(sizes), DEFAULT_PROGRESS_POLICY)
    expect(result.shards).toHaveLength(2)
    expect(result.shards[0].unitIds).toEqual([units[0].id, units[1].id])
    expect(result.shards[1].unitIds).toEqual([units[2].id])
  })

  it('a shard containing a single oversized-but-legal unit (over target, under hard ceiling) is never merged with a following unit', () => {
    const units = [libraryUnit(1), libraryUnit(2)]
    const sizes = { [units[0].id]: 30000, [units[1].id]: 100 } // 30000 > target(24576), <= hard ceiling(32768)
    const result = partitionProgressUnits(browserManifest(units), fixedSizeRenderScaffold(sizes), DEFAULT_PROGRESS_POLICY)
    expect(result.shards).toHaveLength(2)
    expect(result.shards[0].unitIds).toEqual([units[0].id])
    expect(result.shards[0].bytes).toBeLessThanOrEqual(HARD_SCAFFOLD_CEILING_BYTES)
    expect(result.shards[1].unitIds).toEqual([units[1].id])
  })
})

describe('partitionProgressUnits — ceiling: hard 32 KiB scaffold ceiling', () => {
  it('no produced shard ever exceeds the hard ceiling, across every case above', () => {
    const units = Array.from({ length: 41 }, (_, i) => libraryUnit(i + 1))
    const sizes = Object.fromEntries(units.map((u) => [u.id, 800]))
    const result = partitionProgressUnits(browserManifest(units), fixedSizeRenderScaffold(sizes), DEFAULT_PROGRESS_POLICY)
    for (const shard of result.shards) expect(shard.bytes).toBeLessThanOrEqual(HARD_SCAFFOLD_CEILING_BYTES)
  })

  it('one oversized unit (alone exceeding the hard ceiling) throws PROGRESS_UNIT_TOO_LARGE', () => {
    const units = [libraryUnit(1)]
    const sizes = { [units[0].id]: 33000 } // > 32768
    const err = throwsWith(() => partitionProgressUnits(browserManifest(units), fixedSizeRenderScaffold(sizes), DEFAULT_PROGRESS_POLICY))
    expect(err).not.toBeNull()
    expect(err.code).toBe(PROGRESS_UNIT_TOO_LARGE)
    expect(err.code).toBe('PROGRESS_UNIT_TOO_LARGE')
  })

  it('the oversized-unit error identifies which unit id was too large', () => {
    const units = [libraryUnit(1), libraryUnit(2)]
    const sizes = { [units[0].id]: 100, [units[1].id]: 40000 }
    const err = throwsWith(() => partitionProgressUnits(browserManifest(units), fixedSizeRenderScaffold(sizes), DEFAULT_PROGRESS_POLICY))
    expect(err.unitId).toBe(units[1].id)
  })
})

describe('assembleProgress — interleaved global assembly, independent of physical shard order', () => {
  it('reassembles the exact global unit_order from family-grouped shard texts, never physical shard order', () => {
    const partition = partitionProgressUnits(LARGE_MANIFEST, realisticRenderScaffold, DEFAULT_PROGRESS_POLICY)
    const assembled = assembleProgress({
      headerText: '# Test Progress — FIXTURE\n',
      unitOrder: partition.unitOrder,
      shardTexts: partition.shards.map((s) => s.text),
      summary: '## Status Summary\n- Total: 51\n',
    })

    const reExtracted = extractUnitBlocks(assembled)
    expect(reExtracted.map((b) => b.id)).toEqual(partition.unitOrder)

    // Regression guard: naively concatenating shards in their physical
    // (family-grouped) order would NOT reproduce unit_order — proving
    // assembleProgress actually re-sequences by anchor rather than just
    // gluing shard files together end to end.
    const physicalOrderIds = partition.shards.flatMap((s) => s.unitIds)
    expect(partition.unitOrder).not.toEqual(physicalOrderIds)
  })

  it('includes the supplied headerText and summary text in the assembled output', () => {
    const partition = partitionProgressUnits(LARGE_MANIFEST, realisticRenderScaffold, DEFAULT_PROGRESS_POLICY)
    const assembled = assembleProgress({
      headerText: '# Test Progress — FIXTURE\n',
      unitOrder: partition.unitOrder,
      shardTexts: partition.shards.map((s) => s.text),
      summary: '## Status Summary\n- Total: 51\n',
    })
    expect(assembled).toContain('# Test Progress — FIXTURE')
    expect(assembled).toContain('## Status Summary')
    expect(assembled).toContain('- Total: 51')
  })

  it('accepts shard descriptor objects ({ text }) directly, not just raw strings', () => {
    const partition = partitionProgressUnits(LARGE_MANIFEST, realisticRenderScaffold, DEFAULT_PROGRESS_POLICY)
    const assembled = assembleProgress({
      headerText: '# Test Progress — FIXTURE\n',
      unitOrder: partition.unitOrder,
      shardTexts: partition.shards,
      summary: '',
    })
    expect(extractUnitBlocks(assembled).map((b) => b.id)).toEqual(partition.unitOrder)
  })

  it('throws a stable-coded error when unit_order references a unit absent from every shard', () => {
    const err = throwsWith(() => assembleProgress({
      headerText: '',
      unitOrder: ['missing-unit'],
      shardTexts: [],
      summary: '',
    }))
    expect(err).not.toBeNull()
    expect(typeof err.code).toBe('string')
  })

  it('assembled output ends with EXACTLY one trailing LF (derived-snapshot digest stability)', () => {
    const partition = partitionProgressUnits(LARGE_MANIFEST, realisticRenderScaffold, DEFAULT_PROGRESS_POLICY)
    const assembled = assembleProgress({
      headerText: '# Test Progress — FIXTURE\n',
      unitOrder: partition.unitOrder,
      shardTexts: partition.shards.map((s) => s.text),
      summary: '## Status Summary\n- Total: 51\n',
    })
    expect(assembled.endsWith('\n')).toBe(true)
    expect(assembled.endsWith('\n\n')).toBe(false)
  })

  it('never parses or re-renders planner prose — it round-trips block text byte-for-byte', () => {
    const partition = partitionProgressUnits(LARGE_MANIFEST, realisticRenderScaffold, DEFAULT_PROGRESS_POLICY)
    const assembled = assembleProgress({
      headerText: '',
      unitOrder: partition.unitOrder,
      shardTexts: partition.shards.map((s) => s.text),
      summary: '',
    })
    const originalBlocksById = new Map(partition.shards.flatMap((s) => extractUnitBlocks(s.text)).map((b) => [b.id, b.text]))
    for (const block of extractUnitBlocks(assembled)) {
      expect(block.text).toBe(originalBlocksById.get(block.id))
    }
  })
})
