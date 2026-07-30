// PURE: the operator's own words, and what happens when they arrive twice.
//
// `task.raw_user_request_text` has been READ by requestModel.mjs since it was
// written — parseRawRequestText mines it for the seed Confluence URL, the
// supporting issue keys, the research topics and the support-only policy. It
// was never WRITTEN by anything. A consumer with no producer: every run's
// routing was derived from a field that was always empty, and the operator's
// actual request survived only as the derived `request_requirements[].user_text`
// rows the pipeline generated for itself.
//
// THE FIRST CAPTURE WINS, and that is a correctness rule rather than a
// preference. applyRequestModel derives seed URLs and issue keys from this text
// on EVERY load, so letting a later invocation replace it would re-derive the
// routing of a run already half-executed against the earlier one — the run's
// evidence would then answer a question the run is no longer asking.
//
// A LATER, DIFFERENT REQUEST IS NOT DISCARDED. It is recorded as an amendment,
// with its own hash and timestamp, so "the operator changed the ask mid-run"
// stays visible instead of becoming a silent no-op. Amendments do not re-seed
// anything; they are testimony, not configuration.
import { createHash } from 'node:crypto'

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

const normalize = (value) => String(value ?? '').replace(/\r\n/g, '\n').trim()

/**
 * The run.json key a capture GAP is recorded under.
 *
 * Deliberately NOT `operator_request`. A `{captured:false}` variant of that field
 * would be a second shape under one name, and every reader that tests the key's
 * presence rather than its contents — the report reducer and the dashboard's
 * projection both did — would read a gap as a request. Its own key cannot be
 * misread by a reader that has never heard of it.
 */
export const CAPTURE_FIELD = 'operator_request_capture'

const NO_REASON = 'the operator prompt was not captured and no reason was recorded'

/**
 * Pure: the record for a capture that did NOT happen.
 *
 * "Nobody passed --request-file" and "the file was there and unreadable" both
 * reduced to a missing `operator_request`, so an instrumentation failure was
 * indistinguishable from a deliberate omission. This is the difference, written
 * down. It always states a reason: a gap record with nothing in it would
 * reproduce the silence it exists to remove.
 */
export function operatorRequestGap({ reason = null, checkedAt = null, source = null } = {}) {
  return {
    captured: false,
    reason: normalize(reason) || NO_REASON,
    checked_at: checkedAt,
    source,
  }
}

/**
 * Pure: the provenance record for one captured request, or null for no text.
 *
 * The text is carried VERBATIM alongside its hash. A hash alone would let a
 * reader confirm two runs had the same request without ever being able to read
 * it, which is the wrong half to keep — the point of the capture is that a
 * person can see what was asked for.
 */
export function operatorRequestRecord(text, { capturedAt = null, source = null } = {}) {
  const normalized = normalize(text)
  if (!normalized) return null
  return {
    text: normalized,
    bytes: Buffer.byteLength(normalized, 'utf8'),
    sha256: sha256(normalized),
    captured_at: capturedAt,
    source,
    amendments: [],
  }
}

/**
 * Pure: `{ task, run }` with the operator's request applied, or the originals
 * unchanged when there is nothing to apply.
 *
 * Never mutates its arguments — the caller assigns the result, so a rejected
 * capture cannot leave a half-applied task behind.
 */
export function applyOperatorRequest(task, run, text, { capturedAt = null, source = null } = {}) {
  const incoming = operatorRequestRecord(text, { capturedAt, source })
  if (!incoming) return { task, run, applied: false, reason: 'no request text was supplied' }

  const existing = run?.operator_request ?? null
  if (!existing) {
    return {
      task: { ...task, raw_user_request_text: incoming.text },
      run: { ...run, operator_request: incoming },
      applied: true,
      reason: null,
    }
  }

  if (existing.sha256 === incoming.sha256) {
    return { task, run, applied: false, reason: 'the same request text was already captured' }
  }

  // Different text on a later invocation. The original stays authoritative for
  // routing; the new one is recorded so the change is not lost.
  const amendments = Array.isArray(existing.amendments) ? existing.amendments : []
  return {
    task,
    run: {
      ...run,
      operator_request: {
        ...existing,
        amendments: [...amendments, {
          text: incoming.text,
          bytes: incoming.bytes,
          sha256: incoming.sha256,
          captured_at: incoming.captured_at,
          source: incoming.source,
        }],
      },
    },
    applied: false,
    reason: 'a different request was already captured for this run; recorded as an amendment, '
      + 'and the original still drives routing',
  }
}
