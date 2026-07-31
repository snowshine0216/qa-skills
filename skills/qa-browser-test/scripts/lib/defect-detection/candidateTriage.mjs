// skills/qa-browser-test/scripts/lib/defect-detection/candidateTriage.mjs
// The MIDDLE SEGMENT of C3, pure: an executor's `defect_candidates[]` -> dedupeSignals /
// applyAllowlist / classifyIntermittency -> product-defect records. No I/O.
//
// WHY IT EXISTS. `errorChannel.mjs` implemented the whole detection apparatus — cross-
// channel dedup, an expected-failure allowlist, intermittency classification — and its only
// production importer was a BENCHMARK. Nothing on the run path carried an executor's
// observation into it, so C3 was fed at both ends and severed in the middle: capability
// probe -> prompt -> executor reads the channels -> (nothing) -> detection logic with no
// caller. This module is the missing caller, and `candidateTriageRun.mjs` is its I/O edge.
//
// WHERE IT RUNS. Stage 8, which is what the C3 block promises the executor ("dedup happens
// only at Stage 8/9 triage") and therefore the only place dedup may happen without making
// that sentence false. Its output is `product_defects.jsonl`, the store Stage 9's existing
// triage pass (githubIssuesStage -> dedupeDefectsByFingerprint -> severity gate ->
// product_defects_triage.json) already reads and which nothing has ever written.
import { dedupeSignals, applyAllowlist, classifyIntermittency } from './errorChannel.mjs'
import { signalKey } from './errorSignal.mjs'
import { computeFingerprint } from './defectFingerprint.mjs'

/**
 * Pure: one scenario's per-attempt candidate arrays -> its distinct candidates.
 *
 * THE ALLOWLIST IS APPLIED FIRST, per attempt, so a suppressed signal never reaches the
 * intermittency count — otherwise a known-expected failure seen in 3 of 3 attempts would
 * be reported as a rock-solid defect that triage then throws away.
 *
 * THE ATTEMPT AXIS IS THE RETRY AXIS, not the scenario axis. `classifyIntermittency`
 * answers "in how many attempts of THIS unit did the failure reproduce", which is only
 * meaningful within one scenario; the caller therefore passes one scenario at a time.
 * Reproduction across DIFFERENT scenarios is a different question and is answered
 * downstream, by Stage 9's fingerprint dedup.
 *
 * Returns `{ candidates, suppressed }`. Each candidate carries the representative signal,
 * how many raw signals collapsed into it (`occurrences`), which channels saw it
 * (`channels`, a Set — see serializeDedupedSignal before persisting), and its
 * intermittency verdict.
 */
export function triageScenarioCandidates({ perAttemptSignals = [], allowlist = [] } = {}) {
  const filtered = perAttemptSignals.map((attempt) => applyAllowlist(attempt, allowlist))
  const kept = filtered.map((f) => f.kept)
  const suppressed = filtered.flatMap((f) => f.suppressed)

  const tallyByKey = new Map(dedupeSignals(kept.flat()).map((s) => [signalKey(s), s]))
  const candidates = classifyIntermittency(kept)
    .map(({ signal, attempts, reproductions, confidence, stable }) => {
      const tally = tallyByKey.get(signalKey(signal))
      return {
        signal,
        occurrences: tally?.occurrences ?? 1,
        channels: tally?.channels ?? new Set([signal.channel]),
        attempts,
        reproductions,
        confidence,
        stable,
      }
    })
    .sort((a, b) => signalKey(a.signal).localeCompare(signalKey(b.signal)))
  const raw = perAttemptSignals.flat().length
  return {
    candidates,
    suppressed,
    counts: {
      raw,
      allowlisted: suppressed.length,
      deduplicated: raw - suppressed.length - candidates.length,
      surviving: candidates.length,
    },
  }
}

/**
 * Pure: severity for a C3 candidate.
 *
 * It splits on LEVEL alone, and the reason it can is upstream: `normalizeCapture` already
 * drops console log/info/debug and every network response under 400, so everything that
 * reaches here is error-channel by construction. A finer scale (4xx vs 5xx, say) would be
 * a judgement about product impact that this module has no evidence for — and the default
 * `QA_BROWSER_DEFECT_SEVERITY_GATE` is `high`, so guessing low would silently drop real
 * findings out of the triage artifact.
 */
function severityFor(signal) {
  return signal.level === 'warning' ? 'low' : 'high'
}

// Pure: a one-line human title. The url's last path segment is what a reader recognizes
// (`mstr-vi-react-105.js`), so it leads when there is one; a console exception has no url
// and leads with its message instead.
function titleFor(signal) {
  const leaf = signal.url ? signal.url.split('?')[0].split('/').filter(Boolean).pop() : ''
  const what = signal.status != null ? `HTTP ${signal.status}` : signal.level
  const subject = leaf || signal.message.slice(0, 80) || signal.channel
  return `${signal.channel} ${what} — ${subject}`
}

/**
 * Pure: one triaged candidate -> a product-defect record `validateProductDefect` accepts.
 *
 * `source` IS THE CHANNEL, deliberately and literally. The whole reason C3 could not use
 * `errors[].code = "OTHER"` is that the closed enum discards which channel saw the error;
 * carrying it into the defect record's `source` is what keeps that fact all the way to
 * `product_defects_triage.json` and to any issue filed from it.
 *
 * The fingerprint is computed from the SIGNAL, not the scenario, so the same failed chunk
 * observed by six scenarios collapses to one defect at Stage 9 with `occurrences: 6` —
 * which is the correct reading of a lazy bundle that 404s on every dashboard load.
 */
export function candidateToDefect({ scenarioId, candidate, detectedAt }) {
  const { signal, occurrences, channels, attempts, reproductions, confidence, stable } = candidate
  return {
    detected_at: detectedAt,
    scenario_id: scenarioId,
    severity: severityFor(signal),
    title: titleFor(signal),
    fingerprint: computeFingerprint({ source: signal.channel, signal }),
    source: signal.channel,
    observed: signal.status != null
      ? `${signal.channel} reported HTTP ${signal.status} for ${signal.url}: ${signal.message}`
      : `${signal.channel} reported: ${signal.message}`,
    expected: 'no console error and no failed request while the scenario ran',
    evidence: {
      channel: signal.channel,
      channels: [...channels].sort(),
      level: signal.level,
      url: signal.url,
      status: signal.status,
      message: signal.message,
      occurrences,
      attempts,
      reproductions,
    },
    confidence,
    intermittent: !stable,
  }
}
