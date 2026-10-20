// test-support/tests/qpoRatchetScopeThreading.test.mjs
// Pins that the measurement core is genuinely scope-parameterized and that
// the qpo default is unchanged. Without the second assertion in each pair a
// scope argument that is accepted and then ignored would pass silently —
// and would report every other skill as having zero production files.

import { describe, it, expect } from 'vitest'
import { repoRoot } from '../testRoots.mjs'
import { QPO_SCOPE, QBT_SCOPE } from '../qpo-ratchet/scopes.mjs'
import { isProductionModule, listProductionModules } from '../qpo-ratchet/scope.mjs'
import { resolveSpecifier, buildImportGraph } from '../qpo-ratchet/importGraph.mjs'
import { buildInventory } from '../qpo-ratchet/inventory.mjs'
import { deriveFacadeFindings } from '../qpo-ratchet/facadeImportAnalysis.mjs'

const REPO_ROOT = repoRoot()
const QBT_RUNSTAGE = 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'
const QPO_RUNPHASE = 'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs'

describe('isProductionModule is scope-parameterized, qpo by default', () => {
  it('defaults to qpo', () => {
    expect(isProductionModule(QPO_RUNPHASE)).toBe(true)
    expect(isProductionModule(QBT_RUNSTAGE)).toBe(false)
  })

  it('accepts an explicit qbt scope', () => {
    expect(isProductionModule(QBT_RUNSTAGE, QBT_SCOPE)).toBe(true)
    expect(isProductionModule(QPO_RUNPHASE, QBT_SCOPE)).toBe(false)
  })

  it('still excludes the scope-relative test subtree and .test.mjs files', () => {
    expect(isProductionModule('skills/qa-browser-test/scripts/test/foo.mjs', QBT_SCOPE)).toBe(false)
    expect(isProductionModule('skills/qa-browser-test/scripts/lib/a.test.mjs', QBT_SCOPE)).toBe(false)
    expect(isProductionModule('skills/qa-browser-test/scripts/lib/fixtures/a.mjs', QBT_SCOPE)).toBe(false)
  })
})

describe('listProductionModules honours the scope', () => {
  it('lists qa-browser-test production modules including runStage.mjs', async () => {
    const files = await listProductionModules(REPO_ROOT, QBT_SCOPE)
    expect(files).toContain(QBT_RUNSTAGE)
    expect(files.every((f) => f.startsWith('skills/qa-browser-test/scripts/'))).toBe(true)
    expect(files.some((f) => f.includes('/scripts/test/'))).toBe(false)
  })
})

describe('resolveSpecifier honours the scope', () => {
  it('resolves a qbt-internal relative import only under the qbt scope', () => {
    const from = 'skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs'
    expect(resolveSpecifier(from, '../pipeline/runStage.mjs', QBT_SCOPE)).toBe(QBT_RUNSTAGE)
    expect(resolveSpecifier(from, '../pipeline/runStage.mjs')).toBeNull()
  })
})

describe('the graph and inventory reach qa-browser-test under the qbt scope', () => {
  it('buildImportGraph produces real edges, not an empty graph', async () => {
    const files = await listProductionModules(REPO_ROOT, QBT_SCOPE)
    const graph = await buildImportGraph(REPO_ROOT, files, QBT_SCOPE)
    expect(graph.edges.length).toBeGreaterThan(100)
  })

  it('buildInventory measures runStage.mjs rather than reporting zero files', async () => {
    const inventory = await buildInventory(REPO_ROOT, QBT_SCOPE)
    expect(inventory.totals.files).toBeGreaterThan(100)
    const runStage = inventory.modules.find((m) => m.path === QBT_RUNSTAGE)
    expect(runStage).toBeDefined()
    // Deliberately small. This project's stated success criterion is runStage.mjs
    // finishing UNDER 200 lines (Slice 8, closed via `ratchet:qbt:close slice-8`), so
    // any floor at or near that number is a tripwire on the project's own goal, not a
    // real guard — it would start failing the moment the decomposition succeeds. The
    // two assertions above already carry the real weight: `files > 100` proves the
    // scope resolved a real tree, and `runStage` being defined proves this specific
    // module was found in it. All this line-count floor adds beyond those two is "and
    // its line count was computed as a real, non-trivial number" — i.e. not a
    // `measureModule` bug silently returning 0 for a file that plainly is not empty.
    // 20 is comfortably below anything runStage.mjs is likely to shrink to even after
    // Slice 8 (it was 3744 lines originally, 603 as of Slice 7b) while still being
    // unreachable by that kind of broken counter.
    expect(runStage.lines).toBeGreaterThan(20)
  })
})

describe('deriveFacadeFindings honours the scope', () => {
  it('sees an in-scope qbt facade route the qpo default cannot, because resolveSpecifier refuses a qbt-rooted specifier under the qpo scope', async () => {
    const inventory = await buildInventory(REPO_ROOT, QBT_SCOPE)

    // classifyAdvisoryClaims is imported into legacyObjectAdapter.mjs from
    // componentReadiness.mjs, which only re-exports it — its physical home
    // is advisoryClaims.mjs. This is a real, in-scope facade route under the
    // qbt scope: a "scope accepted but ignored" implementation could not
    // produce it, because resolveSpecifier would then check every specifier
    // against QPO_SCOPE's productionRoot and refuse it as out-of-scope.
    const qbtFindings = deriveFacadeFindings(inventory.modules, QBT_SCOPE)
    expect(qbtFindings.facadeRoutedImports).toContainEqual({
      file: 'skills/qa-browser-test/scripts/lib/object-provisioning/legacyObjectAdapter.mjs',
      line: 13,
      name: 'classifyAdvisoryClaims',
      importedFrom: 'skills/qa-browser-test/scripts/lib/object-provisioning/componentReadiness.mjs',
      physicalHome: 'skills/qa-browser-test/scripts/lib/object-provisioning/advisoryClaims.mjs',
    })

    // The qpo default over the SAME modules sees none of this: every
    // binding.source in these qa-browser-test-rooted modules fails
    // isProductionModule under QPO_SCOPE's productionRoot, so
    // resolveSpecifier(fromPath, binding.source) returns null and
    // analyzeBinding treats every import as external/out-of-scope.
    const qpoDefaultFindings = deriveFacadeFindings(inventory.modules)
    expect(qpoDefaultFindings.facadeRoutedImports).toEqual([])

    // The current QBT routes are defectTriage -> defectFingerprint -> lib/redaction
    // and legacyObjectAdapter -> componentReadiness -> advisoryClaims. The former
    // checkJournal -> defectFingerprint -> lib/redaction route ceased to exist when
    // checkJournal switched to the physical home directly: compare the original
    // import at A147:skills/qa-browser-test/scripts/lib/coverage-contract/checkJournal.mjs:15
    // with the current direct import at that path:10. Pin both surviving routes
    // and the exact count so a real routing change still updates this inventory.
    expect(qbtFindings.facadeRoutedImports).toContainEqual({
      file: 'skills/qa-browser-test/scripts/lib/defect-detection/defectTriage.mjs',
      line: 5,
      name: 'redactEvidenceObject',
      importedFrom: 'skills/qa-browser-test/scripts/lib/defect-detection/defectFingerprint.mjs',
      physicalHome: 'lib/redaction.mjs',
    })
    expect(qbtFindings.facadeRoutedImports.length).toBe(2)
    expect(qbtFindings.unresolvableChains.length).toBe(0)
  })
})
