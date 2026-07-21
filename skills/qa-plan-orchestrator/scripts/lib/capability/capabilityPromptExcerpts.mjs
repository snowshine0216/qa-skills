// THE single definition of "which evidence the draft-resolver actually saw"
// (ADR 0025 §4).
//
// Two modules must agree on this exactly, or the grounding gate breaks in one
// of two directions:
//
//   ensureCapabilityEvidence.mjs renders the resolver's prompt from it. The
//   resolver is tool-less by design, so the excerpts inlined here are the ONLY
//   text it can ever quote.
//
//   capabilityDraftPersist.mjs validates every `assertion_span` against it. If
//   it validated against anything WIDER — the whole artifact when this
//   truncated it, or an artifact this shed entirely — the gate would fail OPEN:
//   a span the resolver could not possibly have read would validate clean and
//   be persisted as grounded evidence.
//
// Selection is a pure function of (manifest, fetchRoot): same inputs, same
// included set, same bytes. That is what makes "the validator sees exactly what
// the prompt showed" true by construction rather than by comment.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { GROUNDING_TOOLS } from './capabilityDraftPersistHelpers.mjs'
import { artifactExcerptText } from '../artifact/artifactTextExtraction.mjs'

export const PER_ARTIFACT_MAX_BYTES = 128 * 1024
export const TOTAL_MAX_BYTES = 1.5 * 1024 * 1024
// The draft-resolver has zero tools by design (ADR 0025 §4), so ALL of its
// evidence must arrive inline in one prompt. The byte budget above is
// token-blind and permits ~1.5 MiB — roughly 2x what any subagent context can
// hold. This ceiling is what keeps the rendered prompt actually deliverable,
// with headroom left for the system prompt and the article being authored.
export const TOTAL_MAX_TOKENS = 120_000
// Bytes, not characters. The per-artifact cap below is a UTF-8 BYTE budget, so
// an estimate read off UTF-16 `.length` disagrees with it by up to 3x on
// non-Latin text — a CJK corpus fit nine max-size artifacts under the ceiling
// while really costing ~393K tokens, defeating the one guarantee the ceiling
// exists to give. Identical to the old arithmetic for ASCII, where 1 char == 1
// byte. Still an approximation: CJK runs nearer 3 bytes/token, so this
// under-counts such corpora by ~15% rather than by 250%.
const BYTES_PER_TOKEN = 3.5

// Curated Confluence grounding outranks raw HTTP: when a budget binds, the
// summary the summarizer distilled (ADR 0025 §4) is the LAST thing to shed, no
// matter where it landed in manifest order.
const TOOL_PRIORITY = new Map([['confluence-summary', 0], ['confluence-export', 1], ['http-fetch', 2]])
const toolRank = (tool) => (TOOL_PRIORITY.has(tool) ? TOOL_PRIORITY.get(tool) : TOOL_PRIORITY.size)

// Pure: never split a multi-byte UTF-8 sequence — a truncated artifact must
// still be valid UTF-8 or the excerpt ends in a replacement character that
// appears in neither the prompt nor any honest quote.
export function utf8SafeSlice(buf, maxBytes) {
  if (buf.length <= maxBytes) return buf
  let end = maxBytes
  while (end > 0 && (buf[end] & 0xc0) === 0x80) end -= 1
  return buf.subarray(0, end)
}

export function estimateTokens(text) {
  return Math.ceil(Buffer.byteLength(String(text ?? ''), 'utf8') / BYTES_PER_TOKEN)
}

// Pure: the receipt token an excerpt is cited by. Kept here so the renderer's
// header and the validator's lookup key can never drift apart either.
export const receiptTokenFor = (attempt) => `receipt:${attempt.attempt_id}#${attempt.artifact_id}`

// Pure: every attempt eligible to ground a claim, in prompt order (curated
// Confluence grounding first, per TOOL_PRIORITY; manifest order as the
// tie-break). Split out so the selection loop below reads as budget
// accounting only, not also as "what counts as eligible".
function eligibleAttemptsInOrder(manifest) {
  return (manifest?.attempts || [])
    .filter((a) => a.status === 'ok' && GROUNDING_TOOLS.has(a.tool) && a.artifact)
    .map((attempt, order) => ({ attempt, order }))
    .sort((a, b) => toolRank(a.attempt.tool) - toolRank(b.attempt.tool) || a.order - b.order)
    .map(({ attempt }) => attempt)
}

// I/O edge: read one eligible artifact and reduce it to the (bounded) excerpt
// the prompt would inline. Extracts text BEFORE capping, so the per-artifact
// budget buys 128 KiB of actual prose rather than 128 KiB of markup that
// reduces to a few KiB. Returns `{ ok: false }` for an unreadable file —
// manifest/disk drift, never a budget event — so the caller can skip it
// without charging any bytes/tokens against the total.
async function readCappedExcerpt(fetchRoot, attempt) {
  let buf
  try {
    buf = await readFile(join(fetchRoot, attempt.artifact))
  } catch {
    return { ok: false }
  }
  const text = artifactExcerptText(buf.toString('utf8'))
  const textBuf = Buffer.from(text, 'utf8')
  const capped = utf8SafeSlice(textBuf, PER_ARTIFACT_MAX_BYTES)
  const excerpt = capped.toString('utf8')
  return { ok: true, excerpt, bytes: capped.length, tokens: estimateTokens(excerpt), truncated: capped.length < textBuf.length }
}

// Pure: two ceilings, same shed rule. The byte budget is the original
// contract; the token budget is what actually keeps the prompt DELIVERABLE to
// a zero-tool subagent that must receive every byte of evidence inline.
// Returns the shed reason, or null when `read` still fits under both.
function ceilingReason(totals, read) {
  if (totals.tokens + read.tokens > TOTAL_MAX_TOKENS) return 'token-budget-exhausted'
  if (totals.bytes + read.bytes > TOTAL_MAX_BYTES) return 'total-budget-exhausted'
  return null
}

// Every other degrade path in this lane warns. Without this, a run grounded
// on a third of its evidence is indistinguishable at the console from a
// complete one — the omissions were recorded only inside the prompt text,
// which no operator reads. `announce` is off for the validator, whose job is
// to re-derive the same selection, not to re-report the renderer's decision.
function announceOmissions(announce, omitted) {
  if (!announce || omitted.length === 0) return
  const names = omitted.map((o) => `receipt:${o.attempt.attempt_id}#${o.attempt.artifact_id} (${o.reason})`).join(', ')
  console.warn(`[capability-evidence] CAPABILITY_EVIDENCE_OMITTED: ${omitted.length} grounding artifact(s) did not reach the prompt — ${names}`)
}

// Deterministic given (manifest, fetchRoot). Returns the excerpts the prompt
// inlines, in prompt order, plus every eligible artifact it could NOT fit and
// why.
export async function selectPromptExcerpts(manifest, fetchRoot, { announce = true } = {}) {
  const eligible = eligibleAttemptsInOrder(manifest)
  const included = []
  const omitted = []
  const totals = { bytes: 0, tokens: 0 }

  for (let i = 0; i < eligible.length; i += 1) {
    const attempt = eligible[i]
    const read = await readCappedExcerpt(fetchRoot, attempt)
    if (!read.ok) {
      omitted.push({ attempt, reason: 'unreadable' }) // does not consume budget; try the next one
      continue
    }

    const reason = ceilingReason(totals, read)
    if (reason) {
      // STOP — note this one and every remaining eligible artifact as omitted
      // rather than opportunistically packing a smaller one in out of order.
      for (let j = i; j < eligible.length; j += 1) omitted.push({ attempt: eligible[j], reason })
      break
    }
    totals.bytes += read.bytes
    totals.tokens += read.tokens
    included.push({ attempt, text: read.excerpt, truncated: read.truncated })
  }

  announceOmissions(announce, omitted)
  return { included, omitted }
}

// The validator's view of the same selection: receipt token -> the exact
// excerpt text the prompt carried for it. An eligible-but-omitted artifact is
// deliberately ABSENT rather than mapped to its full text, so a span citing it
// cannot resolve.
export async function promptExcerptsByReceipt(manifest, fetchRoot) {
  const { included } = await selectPromptExcerpts(manifest, fetchRoot, { announce: false })
  return new Map(included.map(({ attempt, text }) => [receiptTokenFor(attempt), text]))
}
