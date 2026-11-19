# Spec: `handoff` (automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-contract`, `review-run`.

## Objective

L7. For each decided case, prepare the packet the next bot needs, and enforce who may get what and
when. V1 writes packets and records approvals. The only consumer it starts is `hand-check` (QA-Test
packets). Diagnose, Fix and Jira packets wait in a queue for you.

## Gates (pure `gateFor(case, hand, approvals, profile)`)

| Target | Eligible cases | Gate | V1 consumer |
|---|---|---|---|
| `qa-test` | `POSSIBLE PROD` (including visual) not already hand-checked within the window | none: written automatically | `hand-check` |
| `diagnose` | hand verdict `FAIL PRODUCT` | an `Approval` with `for: diagnose` | none: queued |
| `fix` | `SCRIPT` with resolved spec, build and error | `profile.handoff.fix.mode`: `plan-only` means the packet says "queue / plan only, do not implement"; `implement` needs your approval to set (ask-first) | none: queued |
| `jira` | hand `FAIL PRODUCT`, plus diagnosis if done | an `Approval` with `for: jira`, separate from any diagnose approval | none: queued |

- **Never eligible:** ENV cases and unresolved POSSIBLE PROD cases for `fix`; any case for `jira`
  without a hand-confirmed product verdict. A case with `couldBeProduct: true` gets a `fix` packet
  only with the doubt printed at its top.
- Approvals are matched by `caseId`. Siblings in the same cluster need their own approval or an
  explicit `--cluster` approval, which records every caseId it covers.

## Packets (`handoff/<target>/<slug>.json` + `.md`)

- JSON = the contract's `HandoffPacket`. Markdown = what a person or bot reads:
  - **qa-test:** the Jira STR shape (`Open <exact URL> as <user> / <password>`, numbered steps,
    `Expect …`), evidence links, ask (repeat 3 times, screenshots, verdict in the Test Bot format),
    allowed actions, and the scripted actions that change data (information, not a gate: owner decision C).
  - **diagnose:** the confirmed steps, the hand evidence, the last-good and first-bad builds known
    from history, the commit range, and the uncertainties. "Diagnosis does not authorize filing or
    fixing."
  - **fix:** exact TC ids, spec, build, error, attempts, mode. ENV and suspected-product doubts are
    stated.
  - **jira:** the confirmed STR, evidence, diagnosis limits, and "Do not file or rewrite an existing
    ticket unless the owner asked in own words."
- **Allowed actions** come from a pure classifier over the spec's action list: page-object method
  names and literal labels matching `save|subscri|share|delete|remove|send|publish|create|schedule|
  export|email|certif` are `needsPermission`; everything else is `allowedActions`. The list is in the
  rule pack (`handoff.permissionPatterns`), so it is reviewed data.
- A `handoff/QUEUE.md` lists every queued packet with its gate state, and `handoff status` prints it.

## Clarified in T15 (2026-11-19)

- **One packet per eligible case and target**: `caseIds: [caseId]`, `representative` = that case,
  file name `slug(caseId)`. Ineligible cases get no packet; `QUEUE.md` lists every packet as `ready`
  or `waiting for Approval for <target>`.
- **Gate tokens:** `qa-test` and `fix` require nothing (ready when eligible); `diagnose` and `jira`
  require `hand-product` + `owner-approval` (an Approval whose `for` names that target).
- **Hand-checked** means a conclusive verdict (PASS, FAIL PRODUCT, FAIL SCRIPT) within the window;
  BLOCKED / INCONCLUSIVE puts a POSSIBLE PROD case back in `qa-test`. The window is applied once, at
  decide time (the case's `hand` is `recentHand` as of the review date), so `review-summary.json`
  `handoff` (sorted eligible caseIds per target) and the packets always agree.
- **fix:** the error is the last failed attempt's message, else a resolved `actual`; the build is the
  build number. Mode text: `plan-only` → "Queue / plan only, do not implement."
- **Permission classifier:** tokens are the called method names and the string literals of each spec
  action, matched case-insensitively; `needsPermission[].action` is the action text and `step` its
  1-based position in the action list. Without pack patterns every action needs permission (fail
  closed); an unresolved action list is stated as UNRESOLVED.
- **Secrets:** packet JSON is the public form with copied secret values scrubbed; non-qa-test
  markdown shows `user / (password not in this packet)`; every handoff file is written 0600.
- **diagnose** builds: the first bad build is the case's build; the last good build and the commit
  range are stated as not known (history records failing calls only). **jira** states that no
  diagnosis is attached.
- **Run flow:** the handoff runs after the publish copy (`rendered → handed-off`), is traced and
  recorded in `run.json` phases (not in `review-summary.json`, which is written at render). A failed
  publish copy stops at `rendered`; `resume` retries it, then hands off. The handoff uses the current
  pack's patterns.
- **approve:** `run.sh approve --run <dir> --case … --for … --note … [--cluster]` (the run folder is
  explicit); refused unless the run is `handed-off` and the caseId belongs to it. An approval for a
  target with no packet yet is still recorded, with a warning. `approvals.jsonl` is read from the
  run's data root (the run folder's fourth parent), the same file the handoff phase reads.

## Checkpoint D fixes (2026-11-19)

- **approve** re-reads `run.json` inside the profile lock, repeats the `handed-off` check and saves from
  that copy. `--for hand-action` also takes an open POSSIBLE PROD call of an earlier run of the profile
  (≤ 30 days, not settled); `--cluster` then covers that call's cluster in its own run. diagnose and jira
  still take only this run's caseIds.
- **approvals.jsonl** appends (and `outcomes.jsonl` dedupe + append) run under one data-root registry lock
  (`registry/.automation-review-registry.mutex.sqlite`, lib/processMutex), so two profiles cannot lose an
  approval or write an event twice.
- **Prose steps** of a qa-test packet are classified with the same `permissionPatterns` when the hand check
  task is built (SPEC-hand-check "Checkpoint D fixes"); the packet itself is unchanged. (Superseded by
  owner decision C: prose steps are context only and are not classified.)

## Owner decision C (2026-11-19, after PR #1231 opened)

"As long as the agent is following the scripts, no permission is required." The packet contract fields
stay: the permission classifier still runs, `allowedActions` and `needsPermission` are written as
before, and `needsPermission` still records the data-changing actions, now as information rather than a
gate. The qa-test markdown section is "Scripted actions that change data (information, not a gate)",
each line `action <n>: \`<action>\` — changes data — scripted, allowed for the hand check`, followed by
"The script does these, so they need no approval. Perform no action outside the script's actions." A
recorded hand-action approval is named as "not needed for scripted actions". No gate, readiness or
`QUEUE.md` change; `approve --for hand-action` still records an approval.

## Testing strategy

Pure table tests for every gate row (eligible / not eligible / waiting for approval), the
permission classifier, and the packet shapes (STR shape, mode text, doubt header). An integration
test checks that approving a case moves its packet from waiting to ready in `QUEUE.md`.

## Boundaries

- Never: send, file or fix in V1; mark a packet ready without its gate; put a password in any packet
  except `qa-test` (which needs it).
- Ask first: switching any profile to `fix.mode: implement`.

## Success criteria

1. No ENV or unresolved case ever appears in `handoff/fix/`, and no unconfirmed case in
   `handoff/jira/` (property test over generated decisions).
2. Every POSSIBLE PROD case has a qa-test packet whose first line is the exact open URL (or the
   explicit UNRESOLVED marker, which makes hand-check BLOCK it).
