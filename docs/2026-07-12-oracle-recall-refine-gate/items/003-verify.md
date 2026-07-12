Verdict: PASS

Subagent: sonnet
Source: /verify (skill loaded via Skill tool); the skill's generic library-surface
guidance ("sample code through the public export") was followed via the real
in-process entry points these modules actually have — `parseQaPlan` and
`validateSpineCoverage`/`validateVocabulary`/`validateSpineShape` are internal
library functions consumed by `runPhase.mjs` in-process (no separate CLI/socket
surface exists for them), so evidence here is real markdown text through the real
parser and real spine/scenario objects through the real validators, exactly as
`runPhase.mjs:1547/1589/1524` calls them — plus the full unit-test evidence the
dispatcher specified.

Entry point exercised:
- `npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs`
- `npx vitest run skills/qa-browser-test/` (full parser-side suite, regression check)
- `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs skills/qa-plan-orchestrator/scripts/test/spineCoverage.fixture.test.mjs skills/qa-plan-orchestrator/scripts/test/validateSpineShape.test.mjs skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs skills/qa-plan-orchestrator/scripts/test/iteratesDocs.presence.test.mjs`
- `npx vitest run skills/qa-plan-orchestrator/` (full orchestrator suite, regression check)
- Throwaway e2e script (scratchpad, not committed): imports the REAL `parseQaPlan`
  (`skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`) and the REAL
  `validateSpineCoverage`/`validateVocabulary`
  (`skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs`) — no mocks,
  no re-implementation — and drives three synthetic-spine scenarios (a/b/c below).
- Static byte-match check (python) of the `- Iterates: <dimension-id> = <value>;
  <value>; …` grammar string across all four rendering sites (`goldenOracle.md`,
  `phase4a.mjs`, `phase4a-contract.md`, `phase4b.mjs`).

Observed behavior (grouped by AC):

**Parser (AC 1-5)** — `npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.iterates.test.mjs`
→ 9/9 passed: absent, single (no Applies-to), Applies-to-then-Iterates, multiple
(order preserved), subset (3 of 4 spine values), parens+spaces (verbatim survival),
and three malformed shapes (no `=`, empty dimension, zero non-empty values) all fall
through as plain steps. Full `skills/qa-browser-test/` suite: **123 files / 1552
tests passed**, no regressions. Read `parseQaPlan.mjs` directly: `ITERATES_RE =
/^Iterates:\s*/` (:63) sits alongside `APPLIES_TO_RE` (:62); the scenario branch
(:170-181) consumes a contiguous run of level-3 `Iterates:` leaves after the
optional Applies-to leaf, each scenario object always carries `iterates: []` or
populated entries (:200); the file header (:20-28) documents the field and the
executor-side-expansion non-goal note verbatim.

**Drafting mandate + phase-4b preservation (AC 6-10)** — grep-confirmed live:
`phase4a.mjs:145-159` has the `## Dimension iteration` block with the grammar
verbatim, the omit-if-no-spine fallback, the enumerate/iterate/disposition mandate,
the "for each declared value" step wording, and the bare-sampling/prose-roll-up ban;
`phase4a-contract.md:45,70-75` mirrors it plus a Forbidden Structure entry;
`phase4b.mjs:30` preserves `Iterates:` lines verbatim, with-or-without-Applies-to,
parallel to the existing Applies-to clause. `phase4Contract.matrix.test.mjs` (6/6
passed) mechanically pins all of this, including byte-identity against
`goldenOracle.md` via its `canonicalGrammarLine()` helper.

**Grammar byte-identity (AC 9)** — independent python byte-match (not reusing the
test's helper) confirms the literal `- Iterates: <dimension-id> = <value>; <value>;
…` (trailing `…` = U+2026, hex `e2 80 a6`) is byte-identical across all four sites:
`goldenOracle.md` (offset 2855), `phase4a.mjs` (17647), `phase4a-contract.md`
(4814), `phase4b.mjs` (4428) — all "MATCH".

**Validator (AC 11-13)** — `spineCoverageValidator.test.mjs` 22/22 passed, including
the "item 003, ADR 0018" per-value-proof describe block: iterated-value accepted,
enumerated-value accepted, mapped-but-undeclared REJECTED with the distinct message,
placeholder id-as-title REJECTED, disposition rescues an unproven mapping,
interaction rows keep the mapping-presence-only rule (AC 12), and off-menu
dimension-id / off-menu value both hard-fail in `validateVocabulary` (AC 13). Read
`runPhase.mjs:1524` confirms the production call site passes `spine.dimensions` as
the new third argument. `spineCoverage.fixture.test.mjs` 2/2 passed: the origin
bare-sampled fixture fails phase 6, the fully enumerate/iterate/disposition-resolved
fixture passes.

**Spine `;`-lint (AC 14)** — `validateSpineShape.test.mjs` 2/2 passed: a `;`-bearing
dimension value is rejected naming the dimension id and value; a clean spine is
unchanged `ok: true`. Read `runPhase2_5.mjs:97-104` confirms the check lives inside
the existing exported `validateSpineShape`, reused by `refine.mjs:512`.

**Phase-5a guard + docs (AC 15-16)** — grep-confirmed: `review-rubric-phase5a.md:452`
carries exactly one guard line naming `Iterates:` and "per-value behavioral
differences"; `review-rubric-phase6.md:116` names the Iterates hard-fail alongside
`(token, mode)`; `docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md`
exists and documents the grammar/tightening/trade-off; `CONTEXT.md:372-391` carries
the 5-term "Dimension iteration (`Iterates:` grammar)" glossary block.
`iteratesDocs.presence.test.mjs` 3/3 passed, mechanically pinning all of this.

**Unit coverage + regression (AC 17)** — Full `skills/qa-plan-orchestrator/` suite:
**197 files / 1579 tests passed**, no regressions from the validator tightening
(mapped ⇒ mapped-AND-proven).

**E2E behavioral check (a/b/c), real parser + real validators, no mocks:**
- **(a)** Plan markdown with `- Iterates: object-type = Metric; Attribute` on one
  scenario, synthetic spine `{dimensions:[{id:'object-type',values:['Metric',
  'Attribute']}]}`, mapping table pointing both rows at that scenario's title →
  `parseQaPlan` emitted `iterates: [{"dimension":"object-type","values":
  ["Metric","Attribute"]}]`; `validateSpineCoverage` returned
  `{"ok":true,"failures":[]}` — **both value rows PASS (proven COVERED)**.
- **(b)** SAME spine; a scenario whose title/steps name ONLY "Metric" (no
  `Iterates:` line — `parseQaPlan` emitted `iterates: []`); mapping table claims
  BOTH `object-type:Metric` and `object-type:Attribute` point at it →
  `validateSpineCoverage` returned `{"ok":false,"failures":["spine row not proven:
  object-type:Attribute (mapped to scenario \"Enumerate Metric Scenario\" but that
  scenario neither names nor iterates value Attribute)"]}` — Metric passed
  (enumerated substring), **Attribute was REJECTED — the P1b invisible-sampling
  hole is closed** (a bare mapping entry no longer silently counts as covered).
- **(c)** Same spine; a scenario with `- Iterates: object-type = Metric;
  Bogus-Value` (Bogus-Value off-menu) → `parseQaPlan` still parsed it leniently
  (`iterates: [{"dimension":"object-type","values":["Metric","Bogus-Value"]}]`,
  confirming parser-lenient/validator-strict, ADR 0012); `validateVocabulary`
  returned `{"ok":false,"failures":["off-menu Iterates value: object-type =
  Bogus-Value (value not in dimension's spine values)"]}` — **hard fail, as
  required**.
- Script summary line: `a: PASS / b: PASS / c: PASS`.

Failures: none.
