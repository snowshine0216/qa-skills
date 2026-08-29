# Stage 2 eyeball — Operator extra key flag and header

Captured 2026-08-29 this turn from `wayfinder/qpo-pr-suspicion-and-defect-refine-s2` (`51431502d`).

## How to get there

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh --help
```

Plus a fixture dump of `buildFinalPlanHeader` with `operator_extra_keys: ['BCIN-9707']`:

```js
import { buildFinalPlanHeader } from './skills/qa-plan-orchestrator/scripts/lib/final/finalPlanHeader.mjs'
buildFinalPlanHeader({
  featureId: 'BCIN-9016',
  task: { operator_extra_keys: ['BCIN-9707'] },
  run: { plan_generated_at: '2026-08-29T00:00:00Z' },
})
```

Also: `skills/qa-plan-orchestrator/SKILL.md` Arguments `--extra-key` bullet and Metadata Header list.

## What good looks like

Repeatable and comma-separated documented. Header line `Operator extra keys | BCIN-9707` when the stamp is non-empty. Row omitted when the stamp is empty. Frozen-bound refuse mentioned on generate and `--refine`.

## `--help` (this turn, exit 0)

Pipeline usage includes `[--extra-key <JIRA-KEY>]...`.

```
  --extra-key <JIRA-KEY> Operator-only. Repeatable and comma-separated. Unions well-formed Jira keys
                         onto task.operator_extra_keys (add-only) so they join the live Phase 1
                         inventory with provenance operator_extra. Membership bypasses --as-of,
                         --exclude-defects, tree membership, and Jira 404. A frozen-bound generate
                         or --refine with a new extra key is refused. No agent may pass this flag.
                         --request-file does not feed this list.
```

Refine usage includes `[--extra-key <JIRA-KEY>]`.

```
  --extra-key <JIRA-KEY> Same Operator extra key stamp as the phase pipeline (see above). Add-only
                         union onto the existing stamp; omit keeps every already-stamped key.
```

## Header dump (this turn)

With `operator_extra_keys: ['BCIN-9707']`:

```
# Feature QA Plan — BCIN-9016

| Field | Value |
| --- | --- |
| Feature ID | BCIN-9016 |
| Operator extra keys | BCIN-9707 |
| Plan Generated | 2026-08-29T00:00:00Z |
```

Empty / missing stamp omits the row:

```
# Feature QA Plan — BCIN-9016

| Field | Value |
| --- | --- |
| Feature ID | BCIN-9016 |
| Plan Generated | 2026-08-29T00:00:00Z |
```

## SKILL.md

Arguments `--extra-key` is operator-only; repeatable + comma-separated; add-only stamp; live inventory provenance `operator_extra`; membership bypass; frozen-bound new extra key refuses; `--request-file` does not feed the list. `--refine` accepted flags include `--extra-key`. Metadata Header lists Operator extra keys when the stamp is non-empty.
