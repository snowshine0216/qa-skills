# Where does RCA and regression classification already live on disk?

Type: research
Status: resolved
Blocked by:

## Question

Where, in this repo and on the primary checkout’s `output/`, do RCA and regression classifications for Customer Defects already exist?

Check primary sources, not operator memory:

- Customer Defect Analysis: `skills/customer-defect-analysis/` and `output/customer-defect-analysis/` (or the main-repo equivalent under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-analysis/`). `changeStatus`, `scopeDomain`, `causation.json`, `root-cause.md`. How many keys have a ledger? Is `proven-regression` persisted anywhere besides that tree?
- `skills/rca/` and `output/rca/`.
- Customer Defect Triage Stage 5 closed-defect records: `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md` and any live `output/customer-defect-triage/` knowledge/closure inventory (`lessons.rootCause`).
- `strategy-knowledge` operational/raw articles sourced from closed Customer Defects.
- Observation outcomes `root_cause_identified` in triage.

Report: path, schema/fields, approximate row/key counts, whether regression is a first-class field, and whether the artifacts are sanitized. No customer text in the findings file.

Do not recommend whether Trends should reuse them. Facts only.

## Answer

CDA is the only live store with first-class `changeStatus` (6/12 keys have `causation.json`; 1 is `proven-regression`, only under that CDA tree). `output/rca/` is absent (0 `rca.md`). Stage 5 `lessons.rootCause` exists only as gate-replay fixtures (3 unique records; live `issues/` inventory absent). `knowledge/raw/customer-defect-triage/` is absent. `root_cause_identified` is a contract outcome with 0 live `observation-result/v1` documents.

Findings: `.scratch/customer-defect-trends/research/03-where-rca-and-regression-already-live.md`
