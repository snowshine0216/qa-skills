# What happens when a live run is missing a required v5 family?

Type: grilling
Status: resolved
Blocked by: 02, 04

## Question

[How does a live evidence gather become a v5 six-family snapshot?](04-live-capture-to-v5-snapshot.md) found that `buildSourceSnapshot` fail-closes on any empty required family, while a successful Current QPO run often has no confluence, no Figma, and no wiki file. Phase 0–1 never writes xf; empty XF after Phase 4.5 does. A live Lock witness would be fake evidence, not Frozen evidence.

When Production generator substitution is the default, what happens on a live family miss?

Decide among (or replace): fail closed and tell the operator which family is missing (require design / Figma / a wiki hit before v5 generate); keep those families optional the way Current QPO does and change the snapshot contract; automatically select the Current QPO pipeline for that run; something else.

Do not reuse the Replay Input adapter. Do not mint a live Lock witness unless this ticket explicitly redefines that name.

## Answer

Live `simplified` uses a requested-only snapshot contract at v5 prepare. Fail closed if **jira** or **github** matcher files are missing. **Confluence** required only if design was ingested. **Figma** required only if `--figma-url` / `--figma-frames-dir` was set. **Wiki** miss is allowed; no extra banner (Phase 0 `no_matches` is enough). **xf is not required at prepare** (Phase 4.5 still runs after the v5 draft).

No live Lock witness. No auto-`comprehensive`. Do not reuse the Replay Input adapter. Recorded BCIN-8194 harness still requires all six families.

## Comments

- 2026-08-18: claimed. Grilling opened on live family-miss policy. Facts: recorded `buildSourceSnapshot` fail-closes on any empty required family (jira, confluence, github, figma, wiki, xf). Successful Current QPO often has no confluence (`--no-design`), no Figma, no wiki file. XF files are written only in Phase 4.5, which the replacement-boundary runs **after** v5 generate — so at prepare time xf is always missing. No Replay adapter. No live Lock witness unless this ticket redefines it. Flag contract has no auto-`comprehensive` per key.
- 2026-08-18: Round 1 agreed. Q1 = requested-only + no xf at prepare. Fail closed on missing jira/github (and confluence/figma only if that family was requested). Wiki miss allowed. No Lock witness. No auto-`comprehensive`. Recorded harness still requires six.
- 2026-08-18: Round 2 agreed. Q2 = wiki miss stays Phase 0 `no_matches`; no extra prepare banner. Resolved.
