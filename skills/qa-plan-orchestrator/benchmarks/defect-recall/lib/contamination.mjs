// Pure sealed-holdout isolation checks and semantic-judge calibration math.
//
// BCED-4819's sealed classification (defect keys, seven High-priority shapes, PR
// keys) may be read ONLY by the evaluator's scoring path. The contamination scan
// asserts none of those sealed tokens appear in any planner-input artifact
// (fixtures/<KEY>/inputs/) or in the recorded active-knowledge digest listing's
// article content. Exact-token containment — never fuzzy — so a finding is always
// reproducible from the bytes. Matching is case-insensitive because issue keys
// remain identifying even when an article changes their casing.

// Pure: exact sealed-token containment over already-loaded file texts,
// independent of casing.
export function scanSealedKeys(files, sealedTokens, kind) {
  return (files ?? []).flatMap(({ path, text }) =>
    (sealedTokens ?? [])
      .filter((token) => typeof text === 'string' && token !== '' && text.toLowerCase().includes(token.toLowerCase()))
      .map((token) => ({ path, key: token, kind })))
}

// Pure: agreement between recorded semantic-judge verdicts and independent
// adjudication rows. Missing/empty calibration is 0 — never assumed calibrated.
export function computeAgreement(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return 0
  const agreeing = rows.filter((row) => row.judge_verdict === row.adjudicated_verdict).length
  return agreeing / rows.length
}

// Pure: reasons the evaluator must refuse to score the sealed holdout.
export function holdoutRefusalReasons({ semanticJudgeAgreement, minAgreement, provenanceLeakCount, contaminationCount }) {
  return [
    ...(semanticJudgeAgreement < minAgreement ? ['semantic_judge_calibration_below_threshold'] : []),
    ...(provenanceLeakCount > 0 ? ['fixture_provenance_leak'] : []),
    ...(contaminationCount > 0 ? ['holdout_contamination'] : []),
  ]
}
