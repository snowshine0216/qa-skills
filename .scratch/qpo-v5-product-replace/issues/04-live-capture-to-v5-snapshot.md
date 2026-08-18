# How does a live evidence gather become a v5 six-family snapshot?

Type: research
Status: resolved
Blocked by:

## Question

Recorded Dynamic-template-v5 `prepare` requires a `sourceRunDir` that `buildSourceSnapshot` accepts: every required family (jira, confluence, github, figma, wiki, xf) has at least one matcher-visible file. The Replay Input adapter is Frozen-evidence only and is out of scope as the live path.

What files does a live Current QPO run actually write that those matchers see? When is a family missing on a normal `run.sh <KEY>` (no design, no Figma, empty XF reservoir, wiki miss)? What is the smallest production path from live Phase 0–1 (plus wiki / XF retrieval) into a `sourceRunDir` that `prepareExperiment` can consume — without Frozen evidence, without the Replay adapter, and without recapture?

Answer from the Current QPO phase writers and `sourceSnapshot.mjs` / `contracts.mjs`, not from operator memory.

## Answer

A live Current QPO `runDir` is already the `sourceRunDir` shape `buildSourceSnapshot` walks. There is no production caller into `prepareExperiment`. The Replay Input adapter is not the live path.

Matcher-visible files: Phase 0 wiki (only on a hit), optional `--figma-frames-dir` / Phase 1 figma metadata, Phase 1 jira / github / optional confluence, and Phase 4.5 `xf_*` (empty reservoir still writes; `--no-xf-audit` writes nothing). Phase 0–1 never writes xf.

A normal `run.sh <KEY>` with `--no-design`, no Figma, a wiki miss, and Phase 4.5 on is not snapshot-complete (confluence, figma, wiki missing; xf only after 4.5). Current QPO treats those absences as success. `requireFamilies` does not.

Smallest honest path: keep live capture, point `sourceRunDir` at that `runDir`, compute the live snapshot SHA, call parameterized `prepare` with that SHA and `--feature`, fail closed on a missing family. Do not mint Lock witnesses, recapture, or invent `qpo-binding.json`. Live Lock witnesses would be fake evidence.

Findings: `.scratch/qpo-v5-product-replace/research/04-live-capture-to-v5-snapshot.md`.

## Comments
