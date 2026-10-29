# strategy-test

Knowledge skill for driving `playwright-cli` against MicroStrategy Library,
Webstation, and BI Web.

**Agent contract:** [`SKILL.md`](SKILL.md) — snippet-first topics, loaded
lazily. Do not copy it here.

## In the five-skill graph

Browser-driving agents invoke this skill’s topics (login, named session,
Library authoring, …) instead of inventing selectors. Findings captured during
a browser run can be promoted into this skill’s topic files via
`bin/strategy-test-run`. (Its original consumer, qa-browser-test, was retired;
see ADR 0051.)

It does not own the wiki ([`strategy-knowledge`](../strategy-knowledge/SKILL.md)).

## Run

A consumer loads only the topic files it needs. For a standalone session:

```bash
bin/strategy-test-run begin
# …browser work…
bin/strategy-test-run capture-finding …
bin/strategy-test-run finalize
```

On Grok, any child that runs this skill’s work inherits the parent model and
thinking effort
([`docs/reference/grok-subagent-dispatch.md`](../../docs/reference/grok-subagent-dispatch.md)).

## Benchmarks and dashboards

- Topic map: see `SKILL.md`.
- Run cost: `bin/strategy-test-cost`.
- Knowledge inventory (after findings land):
  `bash skills/strategy-knowledge/scripts/run.sh dashboard` → http://127.0.0.1:4319
