# Static S6 cohort review

Verdict: **quality gate failed; split audits did not repair output binding**.

S6 fixed six generation responsibilities by splitting coverage/XF audit from checkpoint/quality audit. Its three repeats retained a median 55.66%, scored a median 28.83/100, emitted zero parseable canonical scenarios in every repeat, and used a mean 91,157 estimated tokens.

Retention was more stable than S4, but every repeat had 105–131 structural violations and failed audit closure. The two-audit design added cost without restoring canonical syntax, ledger bindings, Journey nodes, source tokens, template identity, or unique finding namespaces. If a fifth call is added to the next four-call workflow, it should verify deterministic format and binding rather than perform another general audit.

Raw cohort: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/cohorts/static-s6-r3/`.
