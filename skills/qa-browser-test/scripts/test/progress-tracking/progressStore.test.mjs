// I/O boundary tests for the canonical progress store (Task 12 of
// run-dir-sharding). Covers the full validation matrix from the task brief:
// lean manifest.json, strict visible entries, missing/extra shard, malformed
// fragment, wrong membership, wrong local order, duplicate IDs across shards,
// global interleaving assembly, corrupt-canonical-no-fallback, incomplete
// construction state, summary injection from parsed statuses, per-unit
// manifest-parity corruption (title/depth/fixture/dependencies/check id+text+
// order/anchor identity/forbidden heading), header parity against a freshly
// rendered deterministic header, and the checkout/promote + mutation +
// activation-flip semantics.

import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import {
  initializeProgressStore,
  validateCanonicalProgress,
  checkoutProgressShard,
  promoteProgressShard,
  mutateProgressUnit,
  HARD_STAGED_SHARD_CEILING_BYTES,
} from '../../lib/progress-tracking/progressStore.mjs'
import { readProgress, writeLegacyProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { extractUnitBlocks } from '../../lib/progress-tracking/progressFragment.mjs'
import { buildProgressHeader } from '../../lib/test-plan/progressScaffold.mjs'
import { updateCheckBoxById } from '../../lib/progress-tracking/progressMdWriter.mjs'

// ── Fixture: a small interleaved v2 coverage manifest ───────────────────────
// Global browser-unit order deliberately interleaves families (Library, BIWeb,
// Library, Webstation, Library) so family-grouped physical shards can never
// reproduce unit_order by naive concatenation.

const U_LIB_1 = 'scenario-001--Library-Dashboard--view'
const U_BIWEB = 'scenario-001--BIWeb-Document--view'
const U_LIB_2 = 'scenario-002--Library-Dashboard--edit'
const U_WS = 'scenario-002--Webstation-Editor--view'
const U_LIB_3 = 'scenario-003--Library-Dashboard--view'
const BROWSER_UNIT_ORDER = [U_LIB_1, U_BIWEB, U_LIB_2, U_WS, U_LIB_3]

function makeCoverageManifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [
      { id: 'scenario-001', title: 'Login flow', priority: 'P1' },
      { id: 'scenario-002', title: 'Grid sort', priority: 'P2' },
      { id: 'scenario-003', title: 'Export to Excel', priority: 'P2' },
      { id: 'scenario-004', title: 'Desktop-only smoke', priority: 'P3' },
    ],
    execution_units: [
      { id: U_LIB_1, source_scenario_id: 'scenario-001', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
      { id: U_BIWEB, source_scenario_id: 'scenario-001', surface: 'BIWeb-Document', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: U_LIB_2, source_scenario_id: 'scenario-002', surface: 'Library-Dashboard', mode: 'edit', kind: 'browser', coverage_depth: 'master' },
      { id: U_WS, source_scenario_id: 'scenario-002', surface: 'Webstation-Editor', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: U_LIB_3, source_scenario_id: 'scenario-003', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
      { id: 'scenario-004--Workstation-Window--view', source_scenario_id: 'scenario-004', surface: 'Workstation-Window', mode: 'view', kind: 'unsupported', coverage_depth: 'master' },
    ],
    checks: [
      { check_id: 'chk-001a', unit_id: U_LIB_1, dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
      { check_id: 'chk-001b', unit_id: U_LIB_1, dimension: 'cols', value: '7', fixture_name: 'QA-Dash' },
      { check_id: 'chk-002a', unit_id: U_BIWEB, dimension: 'title', value: 'Login flow', fixture_name: 'QA-Doc' },
      { check_id: 'chk-004a', unit_id: U_WS, dimension: 'editor', value: 'opens', fixture_name: 'QA-Dash' },
      { check_id: 'chk-005a', unit_id: U_LIB_3, dimension: 'export', value: 'xlsx', fixture_name: 'QA-Dash' },
    ],
    dependencies: [
      { from: U_LIB_1, to: U_LIB_2, type: 'fixture' },
    ],
  }
}

const ENV_INFO = {
  project: 'BCIN-8194',
  envs: {
    library: { urls: { default: 'https://env/MicroStrategyLibrary' }, users: { admin: 'ai-admin-1' } },
    webstation: { urls: { default: 'https://env/MicroStrategyLibrary/apps/workstation' }, users: {} },
    bi_web: { urls: {}, users: {} },
  },
}

const OBJECTS = {
  standalone_files: [{ name: 'test_prompt_3col.csv' }],
  strategy_objects: [{ name: 'QA-Dash' }],
}

const dirs = []
function makeRunDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true })
})

// Writes the on-disk artifacts the ordinary loader reads context from.
function makeRun({ withObjects = true } = {}) {
  const runDir = makeRunDir('progress-store-')
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeCoverageManifest(), null, 2))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_INFO, null, 2))
  if (withObjects) writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS, null, 2))
  return runDir
}

async function makeInitializedRun(opts) {
  const runDir = makeRun(opts)
  await initializeProgressStore(runDir, {})
  return runDir
}

const canonicalDirOf = (runDir) => join(runDir, 'test_progress')
const shardPathOf = (runDir, file) => join(canonicalDirOf(runDir), 'shards', file)
const readShard = (runDir, file) => readFileSync(shardPathOf(runDir, file), 'utf8')
const writeShard = (runDir, file, text) => writeFileSync(shardPathOf(runDir, file), text)
const readManifestJson = (runDir) => JSON.parse(readFileSync(join(canonicalDirOf(runDir), 'manifest.json'), 'utf8'))

// Pure test helper: rewrite exactly one unit's block inside a shard text,
// keeping the shard's block-joining shape byte-compatible with the store's.
function replaceInUnit(shardText, unitId, from, to) {
  const blocks = extractUnitBlocks(shardText)
  return blocks
    .map((b) => (b.id === unitId ? b.text.replace(from, to) : b.text))
    .join('\n')
}

async function readRejection(runDir) {
  try {
    await readProgress(runDir)
    return null
  } catch (err) {
    return err
  }
}

// ── initializeProgressStore ─────────────────────────────────────────────────

describe('initializeProgressStore — canonical layout construction', () => {
  it('writes the approved canonical layout: manifest.json, header.md, shards/<family>-NN.md', async () => {
    const runDir = await makeInitializedRun()
    expect(existsSync(join(canonicalDirOf(runDir), 'manifest.json'))).toBe(true)
    expect(existsSync(join(canonicalDirOf(runDir), 'header.md'))).toBe(true)
    expect(existsSync(shardPathOf(runDir, 'library-01.md'))).toBe(true)
    expect(existsSync(shardPathOf(runDir, 'biweb-01.md'))).toBe(true)
    expect(existsSync(shardPathOf(runDir, 'webstation-01.md'))).toBe(true)
  })

  it('manifest.json is lean canonical JSON with layout_version/policy/unit_order/shard membership and NO content digests', async () => {
    const runDir = await makeInitializedRun()
    const raw = readFileSync(join(canonicalDirOf(runDir), 'manifest.json'), 'utf8')
    const manifest = JSON.parse(raw)

    // Canonical lean form: recursively key-sorted, minified, exactly one LF.
    expect(raw).toBe(canonicalLeanJson(manifest))
    expect(raw).not.toContain('sha256')

    expect(manifest.artifact_type).toBe('test_progress')
    expect(manifest.layout_version).toBe(1)
    expect(manifest.policy).toEqual({
      max_units_per_shard: 40,
      target_scaffold_bytes: 24576,
      hard_scaffold_ceiling_bytes: 32768,
    })
    expect(manifest.unit_order).toEqual(BROWSER_UNIT_ORDER)

    const library = manifest.shards.find((s) => s.id === 'library-01')
    expect(library).toMatchObject({ family: 'Library', file: 'library-01.md', unit_ids: [U_LIB_1, U_LIB_2, U_LIB_3], count: 3 })
    expect(library.bytes).toBeGreaterThan(0)
  })

  it('header.md is the deterministic scaffold header (exact-name prerequisites, env pool, unsupported rows; no Status Summary)', async () => {
    const runDir = await makeInitializedRun()
    const headerText = readFileSync(join(canonicalDirOf(runDir), 'header.md'), 'utf8')
    expect(headerText).toBe(buildProgressHeader({ manifest: makeCoverageManifest(), envInfo: ENV_INFO, objects: OBJECTS }))
    expect(headerText).toContain('test_prompt_3col.csv')
    expect(headerText).toContain('QA-Dash')
    expect(headerText).toContain('scenario-004 — Desktop-only smoke')
    expect(headerText).not.toContain('## Status Summary')
  })

  it('a run WITHOUT any objects artifact renders (none) prerequisites and still round-trips validation', async () => {
    const runDir = await makeInitializedRun({ withObjects: false })
    const headerText = readFileSync(join(canonicalDirOf(runDir), 'header.md'), 'utf8')
    expect(headerText).toContain('## Prerequisites\n\n(none)')

    const result = await readProgress(runDir)
    expect(result.format).toBe('sharded')
  })

  it('init and validation source objectsAggregate from the SAME repository — a run with prerequisites validates', async () => {
    const runDir = await makeInitializedRun({ withObjects: true })
    const result = await readProgress(runDir)
    expect(result.format).toBe('sharded')
    expect(result.assembledText).toContain('**Standalone files:** test_prompt_3col.csv')
    expect(result.assembledText).toContain('**Strategy objects:** QA-Dash')
  })

  it('throws PROGRESS_ALREADY_EXISTS when a legacy monolith already exists', async () => {
    const runDir = makeRun()
    await writeLegacyProgress(runDir, '# Test Progress — old\n')
    await expect(initializeProgressStore(runDir, {})).rejects.toMatchObject({ code: 'PROGRESS_ALREADY_EXISTS' })
  })

  it('re-initializing an already-canonical run validates it and preserves runtime state (idempotent, never a reset)', async () => {
    const runDir = await makeInitializedRun()
    await mutateProgressUnit(runDir, U_LIB_1, 'runtime', (text) => updateCheckBoxById(text, 'chk-001a', 'pass'))

    await initializeProgressStore(runDir, {})

    expect(readShard(runDir, 'library-01.md')).toContain('- [x] `chk-001a`')
  })

  it('throws PROGRESS_VALIDATION_CONTEXT_MISSING when no v2 coverage manifest is available', async () => {
    const runDir = makeRunDir('progress-store-noctx-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_INFO))
    await expect(initializeProgressStore(runDir, {})).rejects.toMatchObject({ code: 'PROGRESS_VALIDATION_CONTEXT_MISSING' })
  })
})

// ── Read-time structural validation ─────────────────────────────────────────

describe('sharded readProgress — assembly and summary injection', () => {
  it('assembles the exact global interleaved unit_order across family-grouped shards', async () => {
    const runDir = await makeInitializedRun()
    const { assembledText } = await readProgress(runDir)

    const ids = extractUnitBlocks(assembledText).map((b) => b.id)
    expect(ids).toEqual(BROWSER_UNIT_ORDER)

    // Family-grouped physical order differs from the interleaved global order.
    const manifest = readManifestJson(runDir)
    const physicalOrder = manifest.shards.flatMap((s) => s.unit_ids)
    expect(ids).not.toEqual(physicalOrder)
  })

  it('injects a derived Status Summary computed from parsed statuses', async () => {
    const runDir = await makeInitializedRun()
    const { assembledText, parsed } = await readProgress(runDir)
    expect(assembledText).toContain('## Status Summary')
    expect(assembledText).toContain('- Total: 5')
    expect(assembledText).toContain('- Pending: 5')
    expect(parsed.status_summary).toMatchObject({ total: 5, pending: 5, completed: 0 })
  })

  it('the injected summary tracks runtime status mutations', async () => {
    const runDir = await makeInitializedRun()
    await mutateProgressUnit(runDir, U_LIB_1, 'runtime', (text) => text.replace('**Status:** ⏳ Pending', '**Status:** ✅ Pass'))

    const { assembledText, parsed } = await readProgress(runDir)
    expect(assembledText).toContain('- Completed: 1')
    expect(assembledText).toContain('- Pending: 4')
    expect(parsed.scenarios.find((s) => s.id === U_LIB_1).status).toBe('pass')
  })

  it('assembled text ends with exactly one trailing LF (derived snapshot digest stability)', async () => {
    const runDir = await makeInitializedRun()
    const { assembledText } = await readProgress(runDir)
    expect(assembledText.endsWith('\n')).toBe(true)
    expect(assembledText.endsWith('\n\n')).toBe(false)
  })
})

describe('sharded readProgress — strict visible entries and construction state', () => {
  it('rejects an extra visible file under test_progress/', async () => {
    const runDir = await makeInitializedRun()
    writeFileSync(join(canonicalDirOf(runDir), 'notes.txt'), 'stray\n')
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects a missing header.md', async () => {
    const runDir = await makeInitializedRun()
    rmSync(join(canonicalDirOf(runDir), 'header.md'))
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects a missing declared shard file', async () => {
    const runDir = await makeInitializedRun()
    rmSync(shardPathOf(runDir, 'biweb-01.md'))
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects an extra undeclared shard file', async () => {
    const runDir = await makeInitializedRun()
    writeShard(runDir, 'library-99.md', `<!-- unit: ghost -->\n### ghost — Ghost (Library-Dashboard/view)\n`)
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects malformed manifest.json', async () => {
    const runDir = await makeInitializedRun()
    writeFileSync(join(canonicalDirOf(runDir), 'manifest.json'), '{ not json')
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects an incomplete construction state (manifest.json alone, no header/shards)', async () => {
    const runDir = makeRun()
    mkdirSync(canonicalDirOf(runDir))
    writeFileSync(join(canonicalDirOf(runDir), 'manifest.json'), canonicalLeanJson({ artifact_type: 'test_progress' }))
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects an empty canonical directory (never the old detection-stub pass-through)', async () => {
    const runDir = makeRun()
    mkdirSync(canonicalDirOf(runDir))
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('a corrupt canonical directory NEVER falls back to a coexisting legacy monolith (fail closed on ambiguity)', async () => {
    const runDir = await makeInitializedRun()
    rmSync(join(canonicalDirOf(runDir), 'header.md'))
    writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress — legacy decoy\n')
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_LAYOUT_AMBIGUOUS' })
  })
})

describe('sharded readProgress — shard membership, order, and fragment grammar', () => {
  it('rejects a malformed fragment (H3 header id diverging from its anchor)', async () => {
    const runDir = await makeInitializedRun()
    const corrupted = readShard(runDir, 'library-01.md').replace(`### ${U_LIB_2} — `, '### wrong-unit-id — ')
    writeShard(runDir, 'library-01.md', corrupted)
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_FRAGMENT_HEADER_MISMATCH' })
  })

  it('rejects wrong membership (a block physically present in a shard that does not declare it)', async () => {
    const runDir = await makeInitializedRun()
    const stray = extractUnitBlocks(readShard(runDir, 'webstation-01.md'))[0].text
    writeShard(runDir, 'library-01.md', `${readShard(runDir, 'library-01.md')}\n${stray}`)
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects wrong shard-local order (blocks reordered within a shard)', async () => {
    const runDir = await makeInitializedRun()
    const blocks = extractUnitBlocks(readShard(runDir, 'library-01.md'))
    const reordered = [blocks[1], blocks[0], blocks[2]].map((b) => b.text).join('\n')
    writeShard(runDir, 'library-01.md', reordered)
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects duplicate unit membership across shards (manifest and shards consistently duplicated)', async () => {
    const runDir = await makeInitializedRun()
    const manifest = readManifestJson(runDir)
    const webstation = manifest.shards.find((s) => s.id === 'webstation-01')
    webstation.unit_ids = [U_LIB_1]
    webstation.count = 1
    writeFileSync(join(canonicalDirOf(runDir), 'manifest.json'), canonicalLeanJson(manifest))
    const libFirst = extractUnitBlocks(readShard(runDir, 'library-01.md'))[0].text
    writeShard(runDir, 'webstation-01.md', libFirst)
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects an anchor identity consistently renamed away from the manifest (anchor+header agree, membership does not)', async () => {
    const runDir = await makeInitializedRun()
    const renamed = readShard(runDir, 'biweb-01.md')
      .replace(`<!-- unit: ${U_BIWEB} -->`, '<!-- unit: rogue-unit -->')
      .replace(`### ${U_BIWEB} — `, '### rogue-unit — ')
    writeShard(runDir, 'biweb-01.md', renamed)
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('rejects a planner-forbidden global heading inside a unit body', async () => {
    const runDir = await makeInitializedRun()
    const corrupted = replaceInUnit(readShard(runDir, 'library-01.md'), U_LIB_3, '**Setup:**', '## Rogue Global Heading\n\n**Setup:**')
    writeShard(runDir, 'library-01.md', corrupted)
    expect(await readRejection(runDir)).toMatchObject({ code: 'PROGRESS_FRAGMENT_FORBIDDEN_HEADING' })
  })
})

// ── Per-unit manifest parity ────────────────────────────────────────────────

describe('sharded readProgress — per-unit manifest-owned field parity', () => {
  async function corruptAndRead(mutate) {
    const runDir = await makeInitializedRun()
    writeShard(runDir, 'library-01.md', mutate(readShard(runDir, 'library-01.md')))
    return readRejection(runDir)
  }

  it('rejects a corrupt title/source mapping', async () => {
    const err = await corruptAndRead((text) => replaceInUnit(text, U_LIB_1, 'Login flow (Library-Dashboard/view)', 'Totally Different Title (Library-Dashboard/view)'))
    expect(err).toMatchObject({ code: 'PROGRESS_UNIT_PARITY_VIOLATION' })
    expect(err.violations.map((v) => v.kind)).toContain('title_changed')
  })

  it('rejects a corrupt coverage depth', async () => {
    const err = await corruptAndRead((text) => replaceInUnit(text, U_LIB_1, '**Coverage depth:** master', '**Coverage depth:** secondary'))
    expect(err).toMatchObject({ code: 'PROGRESS_UNIT_PARITY_VIOLATION' })
    expect(err.violations.map((v) => v.kind)).toContain('coverage_depth_changed')
  })

  it('rejects a corrupt fixture', async () => {
    const err = await corruptAndRead((text) => replaceInUnit(text, U_LIB_1, '**Fixture:** QA-Dash', '**Fixture:** QA-Imposter'))
    expect(err).toMatchObject({ code: 'PROGRESS_UNIT_PARITY_VIOLATION' })
    expect(err.violations.map((v) => v.kind)).toContain('fixture_changed')
  })

  it('rejects corrupt dependency text', async () => {
    const err = await corruptAndRead((text) => replaceInUnit(text, U_LIB_2, `${U_LIB_1} (fixture)`, `${U_LIB_1} (ordering)`))
    expect(err).toMatchObject({ code: 'PROGRESS_UNIT_PARITY_VIOLATION' })
    expect(err.violations.map((v) => v.kind)).toContain('dependency_changed')
  })

  it('rejects a corrupt check id', async () => {
    const err = await corruptAndRead((text) => replaceInUnit(text, U_LIB_1, '`chk-001a`', '`chk-999x`'))
    expect(err).toMatchObject({ code: 'PROGRESS_UNIT_PARITY_VIOLATION' })
    expect(err.violations.map((v) => v.kind)).toContain('check_text_changed')
  })

  it('rejects corrupt check text', async () => {
    const err = await corruptAndRead((text) => replaceInUnit(text, U_LIB_1, 'rows = 86', 'rows = 99'))
    expect(err).toMatchObject({ code: 'PROGRESS_UNIT_PARITY_VIOLATION' })
    expect(err.violations.map((v) => v.kind)).toContain('check_text_changed')
  })

  it('rejects reordered check lines', async () => {
    const err = await corruptAndRead((text) => replaceInUnit(
      text,
      U_LIB_1,
      '- [ ] `chk-001a` rows = 86 (fixture: QA-Dash)\n- [ ] `chk-001b` cols = 7 (fixture: QA-Dash)',
      '- [ ] `chk-001b` cols = 7 (fixture: QA-Dash)\n- [ ] `chk-001a` rows = 86 (fixture: QA-Dash)',
    ))
    expect(err).toMatchObject({ code: 'PROGRESS_UNIT_PARITY_VIOLATION' })
    expect(err.violations.map((v) => v.kind)).toContain('check_text_changed')
  })

  it('POSITIVE CONTROL: runtime-owned status/glyph and planner-owned Setup/Notes drift never reject a read', async () => {
    const runDir = await makeInitializedRun()
    let text = readShard(runDir, 'library-01.md')
    text = replaceInUnit(text, U_LIB_1, '**Status:** ⏳ Pending', '**Status:** ✅ Pass')
    text = updateCheckBoxById(text, 'chk-001a', 'pass')
    text = replaceInUnit(text, U_LIB_3, '1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>', '1. [ ] Open QA-Dash from the Library home page')
    writeShard(runDir, 'library-01.md', text)

    const { parsed } = await readProgress(runDir)
    expect(parsed.scenarios.find((s) => s.id === U_LIB_1).status).toBe('pass')
  })
})

// ── Header parity ───────────────────────────────────────────────────────────

describe('sharded readProgress — header parity against the freshly rendered deterministic header', () => {
  async function corruptHeaderAndRead(from, to) {
    const runDir = await makeInitializedRun()
    const headerPath = join(canonicalDirOf(runDir), 'header.md')
    writeFileSync(headerPath, readFileSync(headerPath, 'utf8').replace(from, to))
    return readRejection(runDir)
  }

  it('rejects corrupt prerequisites rows', async () => {
    expect(await corruptHeaderAndRead('test_prompt_3col.csv', 'evil_payload.csv')).toMatchObject({ code: 'PROGRESS_HEADER_MISMATCH' })
  })

  it('rejects corrupt environment rows', async () => {
    expect(await corruptHeaderAndRead('| library |', '| library-tampered |')).toMatchObject({ code: 'PROGRESS_HEADER_MISMATCH' })
  })

  it('rejects corrupt unsupported-execution rows', async () => {
    expect(await corruptHeaderAndRead('scenario-004 — Desktop-only smoke', 'scenario-004 — Now Browser Somehow')).toMatchObject({ code: 'PROGRESS_HEADER_MISMATCH' })
  })

  it('validateCanonicalProgress honours an explicitly passed validationContext', async () => {
    const runDir = await makeInitializedRun({ withObjects: true })

    // Same context → ok, and the aggregate carries the assembled text.
    const aggregate = await validateCanonicalProgress(runDir, {
      coverageManifest: makeCoverageManifest(),
      envInfo: ENV_INFO,
      objectsAggregate: OBJECTS,
    })
    expect(aggregate.assembledText).toContain('## Status Summary')

    // A divergent objectsAggregate re-renders a different header → mismatch.
    await expect(validateCanonicalProgress(runDir, {
      coverageManifest: makeCoverageManifest(),
      envInfo: ENV_INFO,
      objectsAggregate: null,
    })).rejects.toMatchObject({ code: 'PROGRESS_HEADER_MISMATCH' })
  })
})

// ── Checkout / promote ──────────────────────────────────────────────────────

const SETUP_PLACEHOLDER = '1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>'

describe('checkoutProgressShard / promoteProgressShard', () => {
  it('staging begins with the deterministic current shard bytes, and repeated checkout is byte-identical', async () => {
    const runDir = await makeInitializedRun()
    const shardText = readShard(runDir, 'library-01.md')

    const first = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    expect(readFileSync(first.stagingPath, 'utf8')).toBe(shardText)
    expect(first).toMatchObject({
      shardId: 'library-01',
      expectedSha256: sha256Bytes(shardText),
      allowedUnitIds: [U_LIB_1],
      actor: 'planner',
    })
    expect(first.stagingPath.includes(`${runDir}/.staging/`)).toBe(true)

    const second = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    expect(second.stagingPath).toBe(first.stagingPath)
    expect(readFileSync(second.stagingPath, 'utf8')).toBe(shardText)
  })

  it('defaults allowedUnitIds to the full shard membership', async () => {
    const runDir = await makeInitializedRun()
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner' })
    expect(checkout.allowedUnitIds).toEqual([U_LIB_1, U_LIB_2, U_LIB_3])
  })

  it('throws PROGRESS_SHARD_NOT_FOUND for an unknown shard id', async () => {
    const runDir = await makeInitializedRun()
    await expect(checkoutProgressShard(runDir, 'library-99', { actor: 'planner' })).rejects.toMatchObject({ code: 'PROGRESS_SHARD_NOT_FOUND' })
  })

  it('a valid planner edit atomically promotes and removes the staging file', async () => {
    const runDir = await makeInitializedRun()
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    const staged = replaceInUnit(readFileSync(checkout.stagingPath, 'utf8'), U_LIB_1, SETUP_PLACEHOLDER, '1. [ ] Sign in to Library as {library.admin.user} and open QA-Dash')
    writeFileSync(checkout.stagingPath, staged)

    await promoteProgressShard(runDir, checkout)

    expect(readShard(runDir, 'library-01.md')).toContain('Sign in to Library as {library.admin.user} and open QA-Dash')
    expect(existsSync(checkout.stagingPath)).toBe(false)
    const { assembledText } = await readProgress(runDir)
    expect(assembledText).toContain('Sign in to Library as {library.admin.user} and open QA-Dash')
  })

  it('a stale digest fails the promote and leaves both staging and the current shard untouched', async () => {
    const runDir = await makeInitializedRun()
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    writeFileSync(checkout.stagingPath, replaceInUnit(readFileSync(checkout.stagingPath, 'utf8'), U_LIB_1, SETUP_PLACEHOLDER, '1. [ ] Planner edit'))

    // A concurrent-in-time runtime mutation moves the shard past the checkout digest.
    await mutateProgressUnit(runDir, U_LIB_3, 'runtime', (text) => updateCheckBoxById(text, 'chk-005a', 'pass'))
    const shardAfterMutation = readShard(runDir, 'library-01.md')

    await expect(promoteProgressShard(runDir, checkout)).rejects.toMatchObject({ code: 'PROGRESS_STALE_CHECKOUT' })
    expect(existsSync(checkout.stagingPath)).toBe(true)
    expect(readShard(runDir, 'library-01.md')).toBe(shardAfterMutation)
  })

  it('an actor-violating edit is rejected and stays in staging (planner touching runtime-owned Status)', async () => {
    const runDir = await makeInitializedRun()
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    const before = readFileSync(checkout.stagingPath, 'utf8')
    writeFileSync(checkout.stagingPath, replaceInUnit(before, U_LIB_1, '**Status:** ⏳ Pending', '**Status:** ✅ Pass'))

    const err = await promoteProgressShard(runDir, checkout).then(() => null, (e) => e)
    expect(err).toMatchObject({ code: 'PROGRESS_EDIT_REJECTED' })
    expect(err.violations.map((v) => v.kind)).toContain('unauthorized_status_change')
    expect(existsSync(checkout.stagingPath)).toBe(true)
    expect(readShard(runDir, 'library-01.md')).not.toContain('✅ Pass')
  })

  it('a structurally malformed staged shard is rejected and stays in staging', async () => {
    const runDir = await makeInitializedRun()
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    writeFileSync(checkout.stagingPath, replaceInUnit(readFileSync(checkout.stagingPath, 'utf8'), U_LIB_1, '**Setup:**', '## Forbidden Heading\n\n**Setup:**'))

    await expect(promoteProgressShard(runDir, checkout)).rejects.toMatchObject({ code: 'PROGRESS_FRAGMENT_FORBIDDEN_HEADING' })
    expect(existsSync(checkout.stagingPath)).toBe(true)
  })

  it('an oversized staged shard (over the 64 KiB staged ceiling) is rejected and stays in staging', async () => {
    const runDir = await makeInitializedRun()
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    const padding = 'x'.repeat(HARD_STAGED_SHARD_CEILING_BYTES)
    writeFileSync(checkout.stagingPath, replaceInUnit(readFileSync(checkout.stagingPath, 'utf8'), U_LIB_1, SETUP_PLACEHOLDER, `1. [ ] ${padding}`))

    await expect(promoteProgressShard(runDir, checkout)).rejects.toMatchObject({ code: 'PROGRESS_STAGED_SHARD_TOO_LARGE' })
    expect(existsSync(checkout.stagingPath)).toBe(true)
  })

  it('an edit to a unit OUTSIDE allowedUnitIds is rejected', async () => {
    const runDir = await makeInitializedRun()
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    writeFileSync(checkout.stagingPath, replaceInUnit(readFileSync(checkout.stagingPath, 'utf8'), U_LIB_3, SETUP_PLACEHOLDER, '1. [ ] Out-of-scope edit'))

    const err = await promoteProgressShard(runDir, checkout).then(() => null, (e) => e)
    expect(err).toMatchObject({ code: 'PROGRESS_EDIT_REJECTED' })
    expect(err.violations.map((v) => v.kind)).toContain('unauthorized_unit_change')
    expect(existsSync(checkout.stagingPath)).toBe(true)
  })

  it('throws PROGRESS_STAGING_MISSING when the staging file is gone at promote time', async () => {
    const runDir = await makeInitializedRun()
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner' })
    rmSync(checkout.stagingPath)
    await expect(promoteProgressShard(runDir, checkout)).rejects.toMatchObject({ code: 'PROGRESS_STAGING_MISSING' })
  })

  // Task 17 obligation 1/2 (post-review) — the full round trip: a runtime tick
  // (mutateProgressUnit) must survive a SUBSEQUENT planner Setup-text rewrite
  // that goes through the real checkout/promote path (not just the pure
  // validateProgressEdit call progressEditPolicy.test.mjs exercises directly).
  it('a runtime-ticked Setup box survives a planner Setup-text rewrite through checkout/promote', async () => {
    const runDir = await makeInitializedRun()
    const TICKED_LINE = '1. [x] <natural language instruction — navigate to the fixture and prepare for checks>'
    await mutateProgressUnit(runDir, U_LIB_1, 'runtime', (text) => text.replace(SETUP_PLACEHOLDER, TICKED_LINE))
    expect(readShard(runDir, 'library-01.md')).toContain(TICKED_LINE)

    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    const staged = replaceInUnit(readFileSync(checkout.stagingPath, 'utf8'), U_LIB_1, TICKED_LINE,
      '1. [x] Sign in to Library as {library.admin.user} and open QA-Dash')
    writeFileSync(checkout.stagingPath, staged)

    await promoteProgressShard(runDir, checkout)

    const promoted = readShard(runDir, 'library-01.md')
    expect(promoted).toContain('1. [x] Sign in to Library as {library.admin.user} and open QA-Dash')
    expect(existsSync(checkout.stagingPath)).toBe(false)
  })
})

// ── mutateProgressUnit ──────────────────────────────────────────────────────

describe('mutateProgressUnit — single-writer runtime mutation', () => {
  it('applies a runtime glyph flip to exactly one unit in its shard', async () => {
    const runDir = await makeInitializedRun()
    const result = await mutateProgressUnit(runDir, U_LIB_1, 'runtime', (text) => updateCheckBoxById(text, 'chk-001a', 'pass'))

    expect(result.changed).toBe(true)
    const shard = readShard(runDir, 'library-01.md')
    expect(shard).toContain('- [x] `chk-001a`')
    expect(shard).toContain('- [ ] `chk-001b`')
  })

  it('repeated runtime reconciliation is deterministic (second identical mutation is a byte-identical no-op)', async () => {
    const runDir = await makeInitializedRun()
    const transform = (text) => updateCheckBoxById(text, 'chk-001a', 'pass')

    await mutateProgressUnit(runDir, U_LIB_1, 'runtime', transform)
    const afterFirst = readShard(runDir, 'library-01.md')
    const second = await mutateProgressUnit(runDir, U_LIB_1, 'runtime', transform)

    expect(second.changed).toBe(false)
    expect(readShard(runDir, 'library-01.md')).toBe(afterFirst)
  })

  it('rejects a runtime transform that alters manifest-owned check text', async () => {
    const runDir = await makeInitializedRun()
    const err = await mutateProgressUnit(runDir, U_LIB_1, 'runtime', (text) => text.replace('rows = 86', 'rows = 99'))
      .then(() => null, (e) => e)
    expect(err).toMatchObject({ code: 'PROGRESS_EDIT_REJECTED' })
    expect(err.violations.map((v) => v.kind)).toContain('check_text_changed')
    expect(readShard(runDir, 'library-01.md')).toContain('rows = 86')
  })

  it('throws PROGRESS_UNIT_NOT_FOUND for an unknown unit id', async () => {
    const runDir = await makeInitializedRun()
    await expect(mutateProgressUnit(runDir, 'scenario-999--Library-X--view', 'runtime', (t) => t))
      .rejects.toMatchObject({ code: 'PROGRESS_UNIT_NOT_FOUND' })
  })

  it('throws PROGRESS_MISSING when no progress artifact exists at all', async () => {
    const runDir = makeRunDir('progress-store-missing-')
    await expect(mutateProgressUnit(runDir, U_LIB_1, 'runtime', (t) => t)).rejects.toMatchObject({ code: 'PROGRESS_MISSING' })
  })

  it('fails closed with PROGRESS_LAYOUT_AMBIGUOUS when legacy and canonical coexist', async () => {
    const runDir = await makeInitializedRun()
    writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress — decoy\n')
    await expect(mutateProgressUnit(runDir, U_LIB_1, 'runtime', (t) => t)).rejects.toMatchObject({ code: 'PROGRESS_LAYOUT_AMBIGUOUS' })
  })
})

// ── Activation flip ─────────────────────────────────────────────────────────

describe('mutateProgressUnit — activation semantics for legacy monoliths', () => {
  it('mutating an existing v2 legacy MONOLITH throws PROGRESS_MIGRATION_REQUIRED', async () => {
    const runDir = makeRun()
    await writeLegacyProgress(runDir, [
      '# Test Progress — BCIN-8194',
      '<!-- coverage_contract_version: 2 -->',
      '',
      `<!-- unit: ${U_LIB_1} -->`,
      `### ${U_LIB_1} — Login flow (Library-Dashboard/view)`,
      '**Status:** ⏳ Pending',
      '**Coverage depth:** master',
      '',
      '**Checks:**',
      '- [ ] `chk-001a` rows = 86 (fixture: QA-Dash)',
      '',
    ].join('\n'))

    await expect(mutateProgressUnit(runDir, U_LIB_1, 'runtime', (t) => t))
      .rejects.toMatchObject({ code: 'PROGRESS_MIGRATION_REQUIRED' })
  })

  it('a v1 legacy monolith is refused by the store with PROGRESS_V1_MONOLITH — v1 stays on the monolithic repository path', async () => {
    const runDir = makeRun()
    await writeLegacyProgress(runDir, [
      '# Test Progress — BCIN-OLD',
      '',
      '## Status Summary',
      '- Total: 1',
      '- Completed: 0',
      '- Failed: 0',
      '- Pending: 1',
      '',
      '### scenario-01 — Login (P1)',
      '**Status:** ⏳ Pending',
      '**Steps:**',
      '1. [ ] Navigate to Library',
      '',
    ].join('\n'))

    await expect(mutateProgressUnit(runDir, 'scenario-01', 'runtime', (t) => t))
      .rejects.toMatchObject({ code: 'PROGRESS_V1_MONOLITH' })

    // The monolithic path itself remains fully functional for v1 runs.
    const { format, parsed } = await readProgress(runDir)
    expect(format).toBe('legacy')
    expect(parsed.scenarios[0].id).toBe('scenario-01')
  })
})
