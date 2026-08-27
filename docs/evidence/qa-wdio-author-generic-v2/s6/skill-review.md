# E3 — Active skill is generic-v2

Review of `skills/qa-wdio-author/SKILL.md` plus linked active references. Tracer proving notes live only under archive/history.

## Visibility checklist

| Claim | Observed |
|---|---|
| User-invoked, `disable-model-invocation: true` | frontmatter |
| CLI usage matches `parseArgs` USAGE | `<FEATURE>`, `--env <alias>`, `--env-url`, `--approve-plan`, `--resume`; no alias literals in SKILL.md |
| Pipeline `analyze → plan → bind` | SKILL.md + `references/stage-legend.md` |
| Empty `binding_requirements` → bind `not_applicable` | SKILL.md Bind section; `references/halt.md` |
| `--approve-plan` attests contract digest, not markdown | SKILL.md Plan section |
| Spawn planner / implementer + receipts | SKILL.md Orchestrator loop; Grok dispatch pointer |
| No BCED / ItemInfo / homeDashboard / u6btx in active skill text | `skillMd.test.mjs` + `hardcodePolicy.test.mjs` |
| BCED proving details only in archive/history | `docs/archive/bced-5250/*`; ADR 0036 records the SQL View lesson as history |
| CI label from config, not a `web_dossier_ci` literal | `references/ci-green.md` uses `defaults.ci_label`; ExtraArgs Binding inlined (no proving-run-blockers link) |
| Env does not halt | `references/halt.md`: default alias comes from config |

Active scan roots for the hard-code policy: `SKILL.md`, `references/`, all of `scripts/lib/`. Not scanned (allowed homes for real cases and aliases): `scripts/test`, `config/environments.json`, `config/defaults.json`, `docs/archive`, `evals`.

## Active pointers

- [references/halt.md](../../../skills/qa-wdio-author/references/halt.md)
- [references/stage-legend.md](../../../skills/qa-wdio-author/references/stage-legend.md)
- [references/automation-contract.md](../../../skills/qa-wdio-author/references/automation-contract.md)
- [references/local-green.md](../../../skills/qa-wdio-author/references/local-green.md)
- [references/ci-green.md](../../../skills/qa-wdio-author/references/ci-green.md)
- [docs/adr/0036-qa-wdio-author-contract-v2.md](../../adr/0036-qa-wdio-author-contract-v2.md)

Archived tracer notes (not linked from SKILL.md):

- `skills/qa-wdio-author/docs/archive/bced-5250/README.md`
- `skills/qa-wdio-author/docs/archive/bced-5250/authoring-targets.md`
- `skills/qa-wdio-author/docs/archive/bced-5250/proving-run-blockers.md`

ADRs 0033–0035 are untouched historical tracer records.

## Old-vs-v2 evals (E1 companion)

Workspace (Documents): `skills/qa-wdio-author-workspace/iteration-1/`

| Eval | v2 | old |
|---|---|---|
| 1 SQL View refactor (BCIN-9122 / TC81200_1, no binds) | 9/9 | 5/9 (tracer `halt_bind` + `homeDashboard`) |
| 2 object-dependent binds (FEAT-SYN folder-filter) | 6/6 skeleton `targetFolder` + `folderPath` only | 3/6 tracer Home/Folder roles |
| 3 custom env existing (FEAT-ENV Dossier_consumption) | 6/6 custom URL + `envuser` + base `release` | 4/6 tracer coupling |

Aggregate `benchmark.md` sorts `old_skill` before `with_skill`, so the printed delta pass_rate is **−0.43** even though v2 is 100% and old is ~57%. Timing/tokens in that workspace are 0 (skill-following artifacts, not live CLI).

Eval 3 v2 still labels the env **alias** column `u6btx` (config default) while the URL is `https://library.example.test/MicroStrategyLibrary/`. The graded expectation is the custom URL, which is present.

Static review: `skills/qa-wdio-author-workspace/iteration-1/review.html` on the Documents checkout.
