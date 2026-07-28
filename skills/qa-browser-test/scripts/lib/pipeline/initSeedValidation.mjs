// skills/qa-browser-test/scripts/lib/pipeline/initSeedValidation.mjs
// Pure shape checks for a --objects-to-create seed, extracted from initStage.mjs's
// runInit. Deliberately import-free: every decision here is made from the parsed
// value alone, so it is testable without a run dir, a temp file or a subprocess —
// which is what the seed rules had previously never been.
//
// The messages ARE the contract. seedIngestion.integration.test.mjs matches on them
// from a subprocess, where stderr is the only observable.

// The top-level arrays a seed may carry. The first six are the pre-matrix vocabulary;
// `objects` belongs to the sub-object-v1 shape and is listed so a matrix that omits
// its schema_version still has a recognized non-empty array to be judged by.
export const RECOGNIZED_SEED_KEYS = [
  'dashboards', 'personal_views', 'documents', 'users', 'standalone_files', 'strategy_objects', 'objects',
]

// Pure: whether `raw` declares the sub-object-v1 matrix schema. BOTH halves matter — a
// manifest claiming the version without an objects[] array is not a matrix, and falls
// through to the recognized-key rule like any other object.
export function isMatrixSeed(raw) {
  return raw?.schema_version === 'sub-object-v1' && Array.isArray(raw.objects)
}

// Pure: throw unless `raw` is a usable seed — a plain object carrying at least one
// NON-EMPTY recognized array, or a sub-object-v1 matrix. Throws rather than returning a
// verdict because the only response to a bad seed is to abort Stage 1.
export function assertSeedShape(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(
      `Stage 1: --objects-to-create must be a JSON object, got: ${
        raw === null ? 'null' : Array.isArray(raw) ? 'array' : typeof raw
      }`
    )
  }
  const hasAny = isMatrixSeed(raw) || RECOGNIZED_SEED_KEYS.some(k => Array.isArray(raw[k]) && raw[k].length > 0)
  if (!hasAny) {
    throw new Error(
      `Stage 1: --objects-to-create has no recognized top-level array (expected one of: ${RECOGNIZED_SEED_KEYS.join(', ')}, ` +
      `or schema_version "sub-object-v1" with an objects[] array). ` +
      `Found keys: ${Object.keys(raw).join(', ') || '(none)'}`
    )
  }
}
