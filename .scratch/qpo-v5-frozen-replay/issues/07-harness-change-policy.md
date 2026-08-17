# May this experiment change the recorded v5 harness?

Type: grilling
Status: open
Blocked by:

## Question

What of the recorded Dynamic-template-v5 harness may change so it can consume golden-backtest-v1 Frozen evidence?

Today `prepare` is pinned to BCIN-8194 and to source SHA `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`. It cannot ingest plan-quality frozen inputs as-is. Decide the change budget: (1) input adapter only, router / boilerplate / four-call ceiling stay pinned; (2) adapter plus family-set changes so extra plan-quality families are visible; (3) prompts or gates may be retuned to chase the Plan-quality score. A later replay that quietly retunes v5 is not a test of the recorded workflow.

## Comments

- 2026-08-17: [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md) treats calls as one half of the Cost bar. If the four-call ceiling stays pinned, calls always beat golden-backtest-v1 maxima (13–19) and estimated tokens decide the Cost bar in practice.
