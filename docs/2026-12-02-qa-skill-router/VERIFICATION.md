# QA workflow router verification

Tested on 2026-12-02 with fresh, authenticated CLI sessions for each prompt.

| Host | Version | Passing scenarios |
|---|---|---:|
| Codex CLI | 0.172.0 | 15 / 15 |
| Claude Code | 2.1.334 | 15 / 15 |
| GitHub Copilot CLI | 1.0.118 | 15 / 15 |

Each host exercised seven natural-language handoffs, explicit invocation,
a polite action request phrased as a question, an informational quotation,
an ambiguous test run, a Jenkins status statement, a named-job repair,
an existing automation-review case fix, and an unapproved-plan stop.

The matrix used the repository router and route reference with isolated
child fixtures. The fixture tool traces show which canonical child was read
and which feature, run, or operation reached it. The unapproved-plan scenario
used the real `qa-test-run` skill, plan parser, and a valid skeleton plan.
All three sessions stopped at approval and left the fixture without a run
folder. Tools were restricted to safe fixture access for these checks.

Copilot CLI's actual checkout listed one enabled `qa-workflow` entry. The
initial discovery also exposed invalid YAML in the existing `k3s-env`
description. Quoting the description restored that entry, and the repeat
listing reported both skills enabled.

## Local tests

- The final `npm test` passed all three gates. Vitest passed **24,197 tests**
  across 2,266 files with one skip. Bash passed all 108 tests, and cleanup
  passed all 13 checks. The command exited 0.
- Focused router, registry, dispatcher, child-entry, and existing workflow
  checks passed **524 tests** across 39 files, with one existing skip.
- The scorecard loopback, customer-comment preflight, WDIO plan approval,
  plan/run checks, exploration input, and summary plan override were covered
  by the focused run.
- The initial test runs inherited `umask 077` from private log setup. Those
  results reflected mismatched fixture file permissions. The clean starting
  revision `9fe03adfd` and the candidate each passed all 44 affected checks
  with `umask 022`. The final `npm test` used that mode and wrote into a
  private log.
- The Bash skill-link allowlist checks the router in both registries.

The primary checkout holds the raw fixture traces and test logs under
`output/qa-workflow-verification/2026-12-02/`. Each final host trace has an
adjacent `.summary.json` result. Provider usage caps did not interrupt the
matrix.
