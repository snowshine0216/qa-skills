// Spoofed-token spine gate (plan 2026-07-16 v5, Item 6.2): a spine JSON
// claims a real `capability:<slug>#<stanza-id>` token (naming the valid.md
// fixture's real slug/stanza) but its emitted values are fabricated -- not a
// subset of that stanza's real values. Chained through REAL production code
// exactly as instructed: resolveCapabilityMatrixPaths locates the article
// under a temp KNOWLEDGE_DIR, readCapabilityMatrixArticle parses its real
// post-subtraction stanzas, then capabilityProvenance.validateCapabilityProvenance
// is asked to credit the spoofed spine against those real stanzas. It must
// reject the fabricated values (values-not-subset) and credit nothing.
import { mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import { capabilityArticleCandidatePath } from '../../../scripts/lib/spine/spineResolverInputs.mjs'

function gateRow(ok, value, threshold, unit, detail) {
  return { ok, value, threshold, unit, detail }
}

export async function measureProvenanceSpoofGate({
  validArticlePath,
  spoofedSpineFixture,
  resolveCapabilityMatrixPaths,
  readCapabilityMatrixArticle,
  validateCapabilityProvenance,
}) {
  const knowledgeDir = await mkdtemp(join(tmpdir(), 'cap-article-spoof-'))
  try {
    const slug = spoofedSpineFixture.slug
    const decision = { feature_type: 'parity-port', capability_applicability: 'required', legacy_reference: 'Fixture Valid Reference' }
    const parityMapEntry = { capability_matrix: slug, capability_reference_hash: hashCapabilityReference(decision.legacy_reference) }

    await mkdir(join(knowledgeDir, 'domain'), { recursive: true })
    await copyFile(validArticlePath, capabilityArticleCandidatePath(slug, knowledgeDir))

    const resolved = await resolveCapabilityMatrixPaths({ decision, parityMapEntry }, { KNOWLEDGE_DIR: knowledgeDir })
    if (resolved.length !== 1) {
      return { gate: gateRow(false, -1, 0, 'spoofed values wrongly credited', 'setup failure: resolveCapabilityMatrixPaths did not resolve the fixture article') }
    }

    const article = await readCapabilityMatrixArticle(resolved[0])
    const result = validateCapabilityProvenance({ spine: spoofedSpineFixture.spine, slug, stanzas: article.stanzas })

    const spoofedDimension = spoofedSpineFixture.spine.dimensions[0].id
    const spoofedValues = spoofedSpineFixture.spine.dimensions[0].values
    const wronglyCredited = result.consumed.filter((c) => c.dimensionId === spoofedDimension && c.values.some((v) => spoofedValues.includes(v)))
    const caughtByValidator = result.errors.some((e) => e.reason === 'values-not-subset' && e.dimensionId === spoofedDimension)

    return {
      resolvedArticlePath: resolved[0],
      consumed: result.consumed,
      errors: result.errors,
      gate: gateRow(
        wronglyCredited.length === 0 && caughtByValidator,
        wronglyCredited.length,
        0,
        'spoofed values wrongly credited',
        wronglyCredited.length === 0
          ? `validateCapabilityProvenance rejected the fabricated values (${JSON.stringify(result.errors)})`
          : `WRONGLY CREDITED: ${JSON.stringify(wronglyCredited)}`,
      ),
    }
  } finally {
    await rm(knowledgeDir, { recursive: true, force: true })
  }
}
