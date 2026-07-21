// Article-selection precision/recall gate (plan 2026-07-16 v5, Item 6.2's
// fourth hard gate): drives the REAL production
// resolveCapabilityMatrixPaths (spineResolverInputs.mjs) against
// fixtures/selection-cases.json's decision/parityMapEntry pairs, using a
// throwaway temp KNOWLEDGE_DIR -- never the committed knowledge/ tree, never
// a parity-map dir of any kind (resolveCapabilityMatrixPaths never reads
// FQPO_PARITY_MAP_DIR; it only takes an in-memory decision/parityMapEntry
// and resolves a file path under the injected KNOWLEDGE_DIR).
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import { capabilityArticleCandidatePath } from '../../../scripts/lib/spine/spineResolverInputs.mjs'

function buildParityMapEntry(kase) {
  if (kase.slug === '__NULL_ENTRY__') return null
  if (!kase.slug) return { feature_type: kase.decision.feature_type }
  return {
    feature_type: kase.decision.feature_type,
    capability_matrix: kase.slug,
    capability_reference_hash: hashCapabilityReference(kase.boundReference),
  }
}

async function materializeCase(kase, knowledgeDir) {
  if (kase.writeArticleFile && kase.slug) {
    const path = capabilityArticleCandidatePath(kase.slug, knowledgeDir)
    await mkdir(join(knowledgeDir, 'domain'), { recursive: true })
    await writeFile(path, `# fixture article for ${kase.id}\n`)
  }
  if (kase.decoySlug) {
    const decoyPath = capabilityArticleCandidatePath(kase.decoySlug, knowledgeDir)
    await mkdir(join(knowledgeDir, 'domain'), { recursive: true })
    await writeFile(decoyPath, `# decoy article, must never be selected for ${kase.id}\n`)
  }
}

function gateRow(ok, value, threshold, unit, detail) {
  return { ok, value, threshold, unit, detail }
}

// I/O: runs every case against the real resolveCapabilityMatrixPaths, in a
// fresh mkdtempSync-style temp KNOWLEDGE_DIR per invocation (cleaned up in
// finally), and returns per-case actuals plus the two gate rows.
export async function measureArticleSelectionGates(cases, resolveCapabilityMatrixPaths) {
  const knowledgeDir = await mkdtemp(join(tmpdir(), 'cap-article-selection-'))
  try {
    const perCase = []
    for (const kase of cases) {
      await materializeCase(kase, knowledgeDir)
      const parityMapEntry = buildParityMapEntry(kase)
      const selected = await resolveCapabilityMatrixPaths({ decision: kase.decision, parityMapEntry }, { KNOWLEDGE_DIR: knowledgeDir })
      perCase.push({ id: kase.id, expectedSelected: kase.expectedSelected, actualSelected: selected.length > 0 })
    }

    const truePositives = perCase.filter((c) => c.expectedSelected && c.actualSelected).length
    const falsePositives = perCase.filter((c) => !c.expectedSelected && c.actualSelected).length
    const falseNegatives = perCase.filter((c) => c.expectedSelected && !c.actualSelected).length
    const expectedPositives = perCase.filter((c) => c.expectedSelected).length
    const actualPositives = perCase.filter((c) => c.actualSelected).length

    const precision = actualPositives === 0 ? (expectedPositives === 0 ? 1 : 0) : truePositives / actualPositives
    const recall = expectedPositives === 0 ? 1 : truePositives / expectedPositives

    const mismatches = perCase.filter((c) => c.expectedSelected !== c.actualSelected).map((c) => c.id)

    return {
      perCase,
      precisionGate: gateRow(falsePositives === 0, precision, 1, 'ratio', mismatches.length ? `mismatches: ${mismatches.join(', ')}` : `${truePositives}/${actualPositives || truePositives} selected cases were correctly expected`),
      recallGate: gateRow(falseNegatives === 0, recall, 1, 'ratio', mismatches.length ? `mismatches: ${mismatches.join(', ')}` : `${truePositives}/${expectedPositives} expected-selected cases were actually selected`),
    }
  } finally {
    await rm(knowledgeDir, { recursive: true, force: true })
  }
}
