# Verification verdict — Plan A detection core vs. REAL `playwright-cli` data

**Session goal (from [`HANDOFF-verification.md`](../HANDOFF-verification.md)):** verify the Plan-A `ErrorSignal`
shape + the 5 deferred nits against real `playwright-cli` console/network output *before* committing to
Plans B/C/D. Verification only — no B/C/D work started.

**Date:** 2026-06-10 · **Verdict:** **GO for B/C/D**, with **two amendments Plan C must absorb** (one new,
one re-scoped). The pure-logic foundation is sound; the gap is entirely in the *not-yet-written* adapter,
exactly where Plan A deliberately drew the line.

---

## How this was verified (real data, real modules — no mocks)

A deterministic local page ([`probe-server.mjs`](probe-server.mjs)) emits every signal class the nits care
about: an uncaught JS exception, `console.error`, `console.warn`, a 404, a 500, and a connection-refused
fetch — each network failure also echoed to the console with the *same* URL so the cross-channel collapse
could be tested. Real `playwright-cli` output was captured two ways:

1. **CLI text** — `playwright-cli console` / `network` (the surface a text-parsing adapter would read):
   [`fixtures/console-default.txt`](fixtures/console-default.txt), [`fixtures/network-default.txt`](fixtures/network-default.txt).
2. **Structured API** — `playwright-cli run-code` registering `page.on('console'|'pageerror'|'requestfinished'|'requestfailed')`
   (the surface a clean adapter would use): [`fixtures/structured-capture.json`](fixtures/structured-capture.json) ← **the committed real-trace fixture (Plan-D T1 *shape*-golden candidate).**

The captured signals were then fed through the **actual Plan-A modules** ([`replay.mjs`](replay.mjs) →
[`fixtures/replay-output.txt`](fixtures/replay-output.txt)) and three nits confirmed by direct module calls
([`nit-probe.mjs`](nit-probe.mjs) → [`fixtures/nit-probe-output.txt`](fixtures/nit-probe-output.txt)).

> Scope caveat: the trace is from a synthetic localhost page, not a live MicroStrategy build. `playwright-cli`
> normalizes console/network identically regardless of origin, so this fully validates the **shape**. The
> MicroStrategy *defect*-golden (handoff item #5) is separately tracked below — it is **blocked on missing
> inputs, not on the shape.**

---

## Q1 — Does the `ErrorSignal` shape hold as-is, or must Plan C's adapter reshape it?

**The 6-field target shape holds. It just doesn't exist anywhere as JSON — Plan C's adapter must *construct*
it, and the construction is non-trivial.** `playwright-cli console`/`network` emit **plain text**, and there
is **no network log file at all** (only a console `.log`). Field-by-field, against real data:

| ErrorSignal field | Reality (structured API) | Reality (CLI text) | Adapter work needed |
|---|---|---|---|
| `channel` | implied by which `page.on` fired | implied by which command | trivial (set per source) |
| `level` | console: `msg.type()` = `error`/`warning` ✓; network: none | console: `[ERROR]`/`[WARNING]` ✓; network: none | **network has no level** — infer from `status>=400` / `[FAILED]` |
| `url` | **always absolute** ✓ | **always absolute** ✓ | none (see Q4) |
| `status` | network `requestfinished`: real number ✓; `requestfailed`: **`null`** (no response object) | network: `=> [404]` parseable; `[FAILED]` = no status | **console carries NO status field** (see Q2) |
| `message` | `msg.text()` / `failure().errorText` (strings) | the text line | none |
| `ts` | **absent** from `page.on` events | absent from CLI stdout; console `.log` has a relative-ms prefix only | **adapter must stamp its own ts** (capture-order index or `Date.now()`) |

**Recommendation: Plan C's adapter should use the structured `run-code` / `page.on(...)` path, not text-parse
the CLI output.** The API gives a real numeric `status`, a clean `msg.type()` level, and absolute URLs;
text-parsing re-derives the same data lossily and invites the `:0` trap below. Either way the adapter owns:
inferring network `level`, mapping `requestfailed → status: null`, and stamping `ts`.

## Q2 — Do a console + network report of the *same* failed request collapse to one `signalKey`?

**Not automatically — this is the headline behavior and it has a real, previously-unidentified adapter
dependency.** Proven in [`replay-output.txt`](fixtures/replay-output.txt):

```
NAIVE adapter  (console status = null):  cross-channel collapsed keys = 1
CORRECTED adapter (status parsed from console prose): cross-channel collapsed keys = 3
```

Why: for an HTTP error, the network event has `status: 404`, but the matching console event
(`Failed to load resource: the server responded with a status of 404`) carries the request URL in its
*location* (absolute ✓) yet exposes the `404` **only inside the English message text** — there is no status
field. A naive adapter sets console `status = null`, so the keys fork:

- network → `req:http://127.0.0.1:8791/api/missing:404`
- console → `req:http://127.0.0.1:8791/api/missing:na`  ← **forks; never collapses**

Only the *connection-refused* case collapses naively, because it is status-less on **both** channels
(`:na` = `:na`). **→ AMENDMENT A (new, P1 for Plan C):** to deliver the cross-channel collapse Plan A
promises, the adapter must give the console and network sides a *consistent* status for the same request —
either by parsing `status of (\d{3})` out of the `Failed to load resource …` prose, or (cleaner) by
**suppressing the console "Failed to load resource" duplicates entirely and trusting the network channel**,
treating console resource-errors as redundant echoes. `signalKey` itself is correct and needs no change.

(Note: user-authored console echoes like `request failed: /api/missing returned 404` key off the **page**
URL, not the request URL, so they remain distinct signals — correct and expected.)

## Q3 — Absolute or relative URLs?

**Absolute, in every structured field** — network `request.url()` and console `location.url` are all
origin-qualified (`http://127.0.0.1:8791/api/missing`). The only relative string (`/api/missing`) appeared
**inside user message text**, which is not used as the signal URL. → `canonicalUrl`'s relative-fallback path
is **not exercised** by real adapter URLs. **Nit #2 confirmed latent/moot.**

## Q4 — Connection-refused → `status: 0`?

**No. The nit's premise is incorrect for this stack.** `page.on('requestfailed')` yields **no response
object → `status: null`** plus `failure().errorText = "net::ERR_UNSAFE_PORT"`. There is no `status: 0`
anywhere in the Playwright API path. The `:0` that appears in the CLI text
(`…net::ERR_UNSAFE_PORT @ http://127.0.0.1:1/dead:0`) is the source **lineNumber** (resource errors have no
line → 0), confirmed by `lineNumber: 0` in the structured capture — **it is not an HTTP status.** Because
both channels yield `:na` for a refused request, they **already collapse with no `0→null` fold.** → **Nit #1
re-scoped (not closed): the danger is not "fold 0→null"; it is "an adapter that text-parses must NOT read the
console location lineNumber `:0` as a status."** If Plan C uses the structured API (Q1 recommendation), the
nit cannot arise.

## Q5 — Evidence payload: flat string or structured object?

`playwright-cli` emits **flat text lines** (strings). The structured `evidence` **object** is built downstream
by the pipeline, not by playwright. So the structured-evidence redaction concern (**nit #3**) is real for the
persistence step — confirmed below.

---

## The 5 deferred nits — disposition against real data

| # | Nit | Verdict | Evidence |
|---|-----|---------|----------|
| 1 | `status: 0 → null` fold | **RE-SCOPED.** Premise wrong (refused = `null`, not `0`). Real rule: don't read console lineNumber `:0` as status; map `requestfailed → null`. Non-issue if adapter uses structured API. | `structured-capture.json` (`requestfailed.status: null`, console `lineNumber: 0`); refused collapses naively in `replay-output.txt`. |
| 2 | relative/malformed URL fallback | **CONFIRMED LATENT / non-issue.** Adapter URLs are absolute. Keep deferred; only matters if adapter ever pulls a URL from message prose (must resolve to origin first). | All `url` fields absolute in `structured-capture.json`. |
| 3 | `redactEvidence` string-only | **CONFIRMED REAL (Stage-9/persistence).** `redactEvidence(object)` returns the **same object ref, secret intact** — silent skip. Caller must map it over each nested string field. | `nit-probe-output.txt`: `returns same ref unredacted: true`, `secret still present: true`. |
| 4 | `readDefects` aborts on one corrupt line | **CONFIRMED REAL.** Throws `SyntaxError` with no file/line context; one bad line kills the whole read. Low-priority hardening. | `nit-probe-output.txt`: `readDefects THREW on corrupt line … (no line/file context)`. |
| 5 | `dedupeSignals` `channels` is a `Set` | **CONFIRMED REAL (persistence).** `JSON.stringify` serializes the Set to `{}` — the cross-channel evidence (which channels saw it) is **lost**. Convert to `Array.from(channels)` before persisting. | `nit-probe-output.txt`: `JSON.stringify drops it … -> {}`. |

### NEW finding — AMENDMENT B (security, P1/P2 for Plan C redaction)

`redactEvidence` **does not redact MicroStrategy's session token in URL query-param form.** With a realistic
MSTR URL, `pwd=hunter2` was redacted but **`authToken=secret123` survived** (and `X-MSTR-AuthToken` is only
matched in *header* `key: value` form, not as a `?authToken=` query param):

```
redacted url: https://[REDACTED_HOST]/MicroStrategyLibrary/api/documents/ABC?authToken=secret123&pwd=[REDACTED]
                                                                              ^^^^^^^^^^^^^^^^^^^^ LEAKED
```

MSTR commonly carries the auth token as a URL query param — this is a real token-leak risk in persisted
evidence. Add a query-param rule (`authToken` / `auth_token` / generic `token`) to `REDACTIONS`. (Bearer,
`Authorization:`, lab host, and bare 10.x/192.168 IP redaction all worked — see `replay-output.txt`.)

---

## Exit criteria — status

- ✅ **Captured real-trace fixture committed** → [`fixtures/structured-capture.json`](fixtures/structured-capture.json)
  (real `playwright-cli` console+network, every signal class). Plan-D T1 **shape**-golden. The MSTR *defect*-golden is item #5 (below).
- ✅ **Written verdict: does the shape hold / which nits are real** → this document. Shape holds as a target;
  adapter must construct it. Nits: #1 re-scoped, #2 latent, #3/#4/#5 real, **+ new Amendments A & B.**
- ✅ **Go / no-go for B/C/D + spec amendments** → **GO.** Spec amendments for `…parallel-exploratory-design.md`
  §6.4/§6.6 listed below.

---

## Spec amendments Plan C/D must absorb (for `docs/superpowers/specs/2026-06-10-qa-browser-test-parallel-exploratory-design.md`)

1. **Adapter source of truth = structured `page.on(...)` via `run-code`, not CLI text-parsing** (§6.4 C3).
   Gives numeric `status`, clean `level`, absolute `url`; avoids the `:0` lineNumber trap.
2. **Amendment A (cross-channel collapse):** adapter must reconcile console-vs-network status for the same
   request — parse `status of (\d{3})` from `Failed to load resource …`, or drop console resource-error
   duplicates and trust the network channel. Without this, only status-less failures collapse.
3. **Network channel has no `level` and no `ts`; `requestfailed` has no `status`** — adapter infers level
   from status/`[FAILED]`, stamps `ts` (capture-order or `Date.now()`), maps refused → `status: null`.
4. **Amendment B (redaction):** add URL query-param token redaction (`authToken`/`auth_token`/`token`) to
   `redactEvidence` before any evidence is persisted (§6.6).
5. **Persistence (Stage-9) owns nits #3 & #5:** map `redactEvidence` over nested evidence strings; convert
   `channels` Set → Array before `JSON.stringify`.

These are **adapter/persistence** concerns — none touch Plan A's merged pure logic. No Plan-A code changed
in this session (per handoff: confirm/deny scoping, don't patch speculatively).

---

## Item #5 (time-sensitive MSTR defective-build T1 trace) — ATTEMPTED, BLOCKED on inputs (not connectivity)

**Connectivity is open:** the Library answers via FQDN/SNI — `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/`
→ `303` (login redirect), `…/api/sessions` → `401`. (Bare-IP returns 404 because istio routes by Host/SNI.)
`tec-l-1169881` Library also → `303`.

**Blocked on missing prerequisites this session cannot satisfy:**

1. **BCED-4819 report absent.** The handoff path `output/defects-analysis/BCED-4819/BCED-4819_REPORT_FINAL.md`
   **does not exist** in this workspace — no repro steps / target objects for defects 5979/5982/5983/5986/5987/5989.
2. **Defective build deploy unconfirmed.** Per memory `[[reference_tec_l_1183620]]`, the helm release is
   **upgraded ~daily** — the pre-#9610/#9621 defective build may have already rolled past. Cannot verify the
   build version corresponds to "before the fix PRs."
3. **Fix-PR status unverifiable.** PRs #9610/#9621 live in a private MSTR **product** repo, not reachable from
   this session's `gh`. The "capture before they merge" window can't be confirmed open or closed here.
4. **Observability caveat (conceptual).** Plan A detects **console/network** signals only; per memory
   `[[project_qa_browser_parallel_exploratory]]` the **content-key oracle is deferred to Phase 2.** If the
   BCED-4819 High defects are data-correctness/visual (not 5xx or console exceptions), a Plan-A console/network
   trace **would not capture them** — making them a poor T1 golden for *this* detector regardless of timing.
   This must be checked against the actual defect descriptions before investing in the capture.
5. **App login credentials** for an authenticated Library session are not confirmed available (SSH creds are
   known; Library app creds are not).

**Recommendation:** run the MSTR defect-golden capture from a session that has (a) the BCED-4819 report in
hand, (b) confirmation the defective build is still deployed and pre-fix, and (c) Library app credentials —
**and first confirm each target defect actually emits a console/network signal** (else it belongs to the
Phase-2 content-key oracle, not Plan A's T1 set). Connectivity, the capture harness ([`capture-structured.js`](capture-structured.js)),
and the adapter shape are all proven here, so that session is purely an env+repro exercise.

---

## Reproduce

```bash
cd docs/2026-06-10-qa-browser-defect-detection/verification
PROBE_PORT=8791 node probe-server.mjs &              # deterministic signal page
playwright-cli -s=pa-probe open http://127.0.0.1:8791/ ; sleep 2
playwright-cli -s=pa-probe console ; playwright-cli -s=pa-probe network
playwright-cli -s=pa-probe2 open about:blank
playwright-cli --raw -s=pa-probe2 run-code --filename=capture-structured.js > fixtures/structured-capture.json
node replay.mjs        # cross-channel collapse: naive=1 vs corrected=3
node nit-probe.mjs     # nits #3/#4/#5
playwright-cli -s=pa-probe close ; playwright-cli -s=pa-probe2 close ; pkill -f probe-server.mjs
```
