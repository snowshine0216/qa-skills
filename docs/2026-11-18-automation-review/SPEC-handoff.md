# Spec: `handoff` (automation-review, V1)

Status: **draft for approval, 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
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
    allowed actions, and steps needing permission.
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
