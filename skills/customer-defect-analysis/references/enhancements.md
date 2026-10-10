# Customer enhancement review

Use this branch for captured BI customer Stories and enhancement intake envelopes.
Keep `ticket/jira.json` with its actual BI key/project, original Story type, customer
request and any supplied `scopeAssessment`. Use the stored Scope Verdict and reason
unchanged; do not infer ownership from the BI prefix or Google Sheets wording.
BI-1420 (Library folder navigation) and BI-1421 (Google Sheets add-in grouped
visualizations) are enhancement examples whose summaries do not establish a final owner.

After ordinary attachment and complaint-identity intake, call
`decideIntakeMode({ signals, issue: capturedSnapshot })` and persist its entire result
in `analysis/intake-decision.json`, including `issueIdentity`. Enhancements select
`artifact-only` with an enhancement-review rationale. Review the requested capability,
record what evidence supports it and what remains unknown, then draft. Customer or
support reproduction of current behavior alone does not prove a defect or historical
regression and does not start technical RCA. `decideDiagnosis` also checks captured
identity when it is supplied. Ordinary defects keep equivalent reproduction, runtime
artifacts, causal proof and all current gates.

Use the existing artifact-only comment headings. In the visible draft retain the
BI key, `Story`, `Customer enhancement`, and supplied Scope Verdict/reason. Describe
an enhancement request and evidence gaps rather than a proven failure. Keep
`failureLayer` unresolved, `changeStatus` unresolved or no-regression-evidence, and
`causalStatus` unresolved or unproven. Do not claim an introducing change. Use
unsupported-capability only with the existing authoritative capability evidence;
otherwise keep scopeDomain unresolved. Preserve the original complaint and the
existing complaint lock when required.

Run the normal draft, evidence and workflow preflights and dry-run publish. The
publish workflow independently reads captured Jira identity, checks persisted intake
identity/mode and rejects causal claims for enhancements, including legacy-ledger
fallbacks. It still requires attachment review, complaint identity, evidence and
recommended ownership. Show the Markdown draft and wait for the existing explicit
approve-to-post decision. Intake, dashboard visibility and Others notices never
authorize a Jira comment. An independently evidenced actual defect is separate
investigation work and keeps its equivalent-reproduction and causal proof gates.
