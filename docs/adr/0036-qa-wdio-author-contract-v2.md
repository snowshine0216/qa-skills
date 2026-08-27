# Automation contract is the machine authority for generic-v2

qa-wdio-author generic-v2 treats a versioned `ledger/automation_contract.json` as
the machine authority. `work/automation_plan.md` is a human projection of that
contract. `--approve-plan` attests the canonical contract digest, not the
markdown bytes.

The pipeline is `GENERIC_V2_PIPELINE`: init → inputs → analyze → plan → bind →
author → local_run → pr → ci_job → ci_run → finalize. Analyze drafts the
contract; plan projects it; bind runs only after plan approval.

Empty `binding_requirements` close bind as `not_applicable` with no map and no
halt. The BCIN-9122 SQL View request (`TC81200_1` /
`ReportEditor_sqlView_1.spec.js`) needed no item-description roles; a bind halt
that demanded them was a tracer leftover, not a general rule. That lesson is
history here, not an active skill-doc path.

## Considered Options

- Keep parsing the markdown plan table as machine input — rejected: every
  downstream stage stayed coupled to prose and to one tracer's columns.
- Mutate the legacy-v1 ten-row profile in place — rejected: historical
  dashboards would gain false `not_run` rows and lose their original meaning.
- Always demand a universal bind map — rejected: existing suites that already
  identify the target through constants would halt on irrelevant keys.
- Keep feature, suite, spec, TC, host, user, and head-branch literals in active
  skill text and runtime — rejected: that is the BCED-5250 proving-run skill,
  not a general author. Historical tracer ADRs 0033–0035 remain intact; the
  active skill and `scripts/lib` must not hard-code those identities.
- Keep environment aliases and CI defaults as JavaScript enums — rejected:
  aliases and `defaults.ci_label` belong in validated config data
  (`config/environments.json`, `config/defaults.json`).

## Consequences

- A mutated contract JSON invalidates a previous `--approve-plan`; rewriting the
  markdown projection does not.
- Bind skeleton keys come only from the approved contract.
- Active `SKILL.md` and `references/` describe the generic contract workflow.
  Real BCIN/BCED cases live in tests, evals, evidence, and archive.
