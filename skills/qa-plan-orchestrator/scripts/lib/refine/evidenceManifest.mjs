// Pure evidence-hash manifest builder (spec §5 step 6). Moved verbatim out of
// refine.mjs (batch-7, step 2) — this was the ONE symbol runPhase.mjs statically
// imported from refine.mjs (alongside parseLintBaseline) for its own phase-7
// buildRefineEvidenceManifest; that import now points here directly, at the
// physical home, never through the refine.mjs facade. refine.mjs itself no
// longer needs this symbol (it dynamic-imports buildRefineEvidenceManifest,
// runPhase.mjs's own wrapper, which calls this hashing primitive internally).
import { createHash } from 'node:crypto'

// Pure: sha256 hex digest of one evidence file's content. Hashes RAW BYTES
// when given a Buffer/Uint8Array (figma capture outputs and other binary
// artifacts must never round-trip through a lossy utf8 string decode —
// Task 4.6's reviewer flagged exactly this gap in buildRefineEvidenceManifest,
// deferred to this task). A plain string (the common context/*.md case, and
// what the literal brief test passes) hashes exactly as before.
function hashEvidenceContent(content) {
  const data = Buffer.isBuffer(content) || content instanceof Uint8Array ? content : String(content)
  return createHash('sha256').update(data).digest('hex')
}

// Pure: builds the evidence-hash manifest (spec §5 step 6) from an ordered
// list of { path, content } pairs — content hashes of every context/ file,
// figma capture output, and spine input. No I/O here; the caller (phase 7 /
// --refine) is responsible for reading files and assembling the pairs.
export function buildEvidenceManifest(fileHashPairs) {
  const hashes = {}
  for (const { path, content } of fileHashPairs || []) {
    hashes[path] = hashEvidenceContent(content)
  }
  return { hashes }
}
