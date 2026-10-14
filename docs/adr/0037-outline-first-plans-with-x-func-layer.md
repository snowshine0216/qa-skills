# Plans are outline-first, with X-Func as a canonical layer

BCIN-152 published a plan with an invented `X-Func` layer, no EndToEnd or
Platform, and a second Core Functional Flows after Pendo. The simplified (v5)
generator decided layers, subcategories, and 100+ scenarios in one agent pass,
and no gate on that path checked the tree, so a wrong structure was only
visible after every scenario was written. We decided:

- **X-Func is canonical**, directly after Core Functional Flows. It holds how
  the feature behaves together with other product functions (sort, filters,
  page-by, drill, custom sort, export, prompt, security filter, design vs
  consumption). Platform legs stay under Platform. No other top layer and no
  `top_layer_exception` escape hatch.
- **A plan outline comes first.** A new `v5-outline` step, after v5-analyze,
  writes `plan_outline.md`: layers, subcategories, intents, assigned evidence,
  and shared setups — no scenarios. XF pattern selection moves before it, so
  selected patterns are outline entries instead of post-draft insertions.
  The step dispatches the existing `qa-coverage-mapper` role (sonnet tier)
  with an outline-specific prompt rather than a new role: the mapper already
  turns spine/brief evidence into layered coverage, and a separate role would
  duplicate its agent definition and Codex mirror with no different tools or
  tier. Split it out if the outline prompt and the mapper's own prompt diverge.
- **The outline gate asks the operator only on a problem.** A clean outline
  continues; a problem halts with the outline path, the operator edits that
  file, and `--resume` re-gates it.
- **The outline is locked.** Draft, refactor, 5b, and phase 7 may change
  scenarios, never the layer/subcategory tree; a mismatch redrafts once, then
  the stall rule halts.
- **Large layers fan out.** When Core Functional Flows or X-Func has more than
  10 subcategories, each subcategory is drafted by its own cheaper subagent;
  code stitches fragments into their outline slots, and the orchestrator writes
  only cross-subcategory content.

Applies to the `simplified` generator. `comprehensive` gets the X-Func layer and
the final layer gate only.

## Considered Options

- Keep generate-then-review and add a final layer gate — rejected: fixing a
  wrong tree after 100+ scenarios exist means moving them one by one, and 5b
  rounds polish the wrong structure (86 min on BCIN-152).
- Keep cross-functional checks as a Core Functional Flows subcategory —
  rejected by the operator: they are reviewed and owned as their own tier.
- Always ask the operator to approve the outline — rejected: adds a wait to
  every run for no benefit when the gate is clean.

## Consequences

- Reverses `category-layer-defect.md` (BCIN-152 run `20261012T070037Z-c3900141`),
  which treated `X-Func` as invalid.
- The XF `target_category` enum gains `X-Func`.
- Phase 4.5 no longer creates sections after drafting.
