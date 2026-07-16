// Versioned sibling-candidate ranker configuration (spec §5, plan Task 6).
// Every weight/threshold literal below is copied verbatim from spec §5.
// Pure data + a canonical-JSON hash helper. Any value change here requires
// a `ranker_version` bump and a regenerated frozen evaluation report
// (plan Global Constraints).

import { canonicalize, sha256Hex } from './canonicalJson.mjs'

export const RANKER_CONFIG = {
  ranker_version: 'sibling-ranker-v1',
  weights: {
    // stage1 = 10*title_phrase + 6*excerpt_phrase
    //   + sum(idf(t) * (4 if t in title + 2 if t in excerpt)) for distinctive tokens
    //   + 3*title_surface + 1*excerpt_surface
    //   + min(2, max(0, (candidate_YYMM - oldest_catalog_YYMM) / 12))
    stage1: {
      title_phrase: 10,
      excerpt_phrase: 6,
      distinctive_idf_title: 4,
      distinctive_idf_excerpt: 2,
      title_surface: 3,
      excerpt_surface: 1,
      recency_max_bonus: 2,
      recency_divisor_months: 12,
    },
    // stage2 = stage1 + 4*page_body_phrase + 6*xmind_phrase
    //   + sum(idf(t) * (1 if t in page body + 1.5 if t in any XMind))
    stage2: {
      page_body_phrase: 4,
      xmind_phrase: 6,
      distinctive_idf_body: 1,
      distinctive_idf_xmind: 1.5,
    },
  },
  thresholds: {
    stage1_min: 12,
    stage2_min: 16,
    hydrate_cap: 12,
    select_cap: 5,
  },
}

export function rankerConfigHash(config) {
  return sha256Hex(canonicalize(config))
}
