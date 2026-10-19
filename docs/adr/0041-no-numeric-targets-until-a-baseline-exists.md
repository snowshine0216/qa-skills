# No numeric targets until a baseline exists; reports show trends only

Status: accepted (owner approval 2026-10-19, T11 package). Spec: qa-progress spec v1.1 (amends #986).

The owner sets targets at the **first quarterly review** (2027-01-04). Until then:
- Every report shows counts, rates, intervals and trends with **no met/unmet verdict**.
- The six #935 goals are reported as baseline/trend rows only.
- The 10% customer-resolution proxy is shown as a measured value and trend, with no judgment.

At the first quarterly review the owner approves targets through the existing goal-config `draft → approve` path (#981 / #986 R15), effective from the approved date. Verdicts appear only for periods after that date, and are never retroactive.
- **Why:** the roadmap rule ("no targets until there's a baseline") and #924's note that most Q4 targets were only proposed.
