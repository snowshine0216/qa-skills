# What stays in the executor preamble vs the per-unit stub?

Type: grilling
Status: open
Blocked by:

## Question

`buildScenarioPrompt` still concatenates `renderKnownGapsBlock()` with all three GAP-2607 dossiers on every unit, plus C3 recipe, finding schema, JSON contract, and screenshot-sandbox prose. Harvest units sat on a ~6.8–7.3k input-token floor. This map trims; it does not require Grok `cache_read`.

What is run-invariant preamble versus per-unit stub (steps, oid, lane session, known leftovers)? When is GAP-2607 included (selector widget named in the unit vs never on Library Home description / SQL-view Save As / Export Options)? What screenshot-root prose can die once the hop is orchestrator glue rather than a child recipe (screenshot run-dir as an allowed root stays fog)?

## Comments
