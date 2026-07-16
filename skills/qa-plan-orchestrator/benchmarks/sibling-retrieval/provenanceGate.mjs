// Provenance-invalid-credited gate measurement (I1, adversarial review;
// spec §9's "invalid sibling provenance credited as consumed: zero"). This
// gate used to be a hardcoded `{ok:true, value:0}` stub -- it never actually
// re-derived from what the provenance code did. This module makes it a REAL
// measurement: it builds a manifest with one legitimately selected+usable
// artifact via the REAL scripts/lib/sibling/manifest.mjs buildSiblingManifest
// (pure, no fs), then runs the REAL extractSiblingProvenance ->
// validateSiblingProvenance -> deriveSiblingSourceAccounting chain
// (scripts/lib/sibling/provenance.mjs) against a spine that cites ONLY
// invalid sibling tokens: an unknown page id, a page the manifest explicitly
// rejected, and a stale-generation (version-mismatched) attachment
// reference. None of the three must ever be credited as consumed, and the
// derived accounting outcome must not become 'used'. Deterministic, no fs,
// no network, no LLM.
import { buildSiblingManifest } from '../../scripts/lib/sibling/manifest.mjs'
import {
  extractSiblingProvenance,
  validateSiblingProvenance,
  deriveSiblingSourceAccounting,
} from '../../scripts/lib/sibling/provenance.mjs'

function invalidProvenanceManifest() {
  return buildSiblingManifest({
    generation: {
      generation_id: 'gate-gen-1',
      generation_path: 'context/sibling_plans_PROVENANCE-GATE/generations/hash1/gate-gen-1',
      created_at: '2026-07-15T00:00:00.000Z',
      index_page_id: '4895441192',
      outcome: 'used',
      profile_hash: 'hash1',
      ranker_version: 'sibling-ranker-v1',
      ranker_config_hash: 'rankerconfighash1',
      degraded: false,
    },
    profile: {},
    ranking: {
      selected: [{ page_id: '111', title: 'Legit Sibling', stage1_score: 20, stage2_score: 24, score_reasons: [] }],
      rejected: [
        { page_id: '222', title: 'Rejected Sibling', stage: 'stage1', score: 4, reason_code: 'below-threshold', reason: 'stage score 4 is below the required minimum 12' },
      ],
    },
    artifacts: [
      {
        kind: 'page-md',
        page_id: '111',
        status: 'usable',
        path: 'context/sibling_plans_PROVENANCE-GATE/generations/hash1/gate-gen-1/111.page.md',
        byte_size: 20,
        sha256: 'a'.repeat(64),
      },
    ],
    failures: [],
  })
}

// Cites nothing but invalid tokens: an unknown page id (never discovered by
// this manifest), a page the manifest recorded as rejected (present, but
// never selected), and a stale-generation attachment reference (a version
// number the current manifest's artifacts[] does not carry -- classified
// unknown-or-stale-generation by provenance.mjs's classifyInvalidToken).
function invalidOnlySpine() {
  return {
    dimensions: [{ id: 'd1', source: 'sibling:UNKNOWN-000#page' }],
    interactions: [{ id: 'i1', source: 'sibling:222#page' }],
    platform_matrix: [{ token: 'p1', provenance: 'sibling:333#attachment:att1@v99' }],
  }
}

// Returns the measured gate row: value = count of invalid tokens wrongly
// credited as consumed PLUS 1 if the derived accounting outcome wrongly
// reads 'used' despite zero legitimately-consumed tokens (must be 0/0).
export function measureProvenanceInvalidCreditedGate() {
  const manifest = invalidProvenanceManifest()
  const spine = invalidOnlySpine()

  const tokens = extractSiblingProvenance(spine)
  const { consumedArtifactIds } = validateSiblingProvenance({ tokens, manifest })
  const accounting = deriveSiblingSourceAccounting({ manifest, consumedArtifactIds })

  const wronglyCredited = consumedArtifactIds.length
  const outcomeLeakedUsed = accounting.outcome === 'used' ? 1 : 0
  const value = wronglyCredited + outcomeLeakedUsed

  return { ok: value === 0, value, threshold: 0, unit: 'cases' }
}
