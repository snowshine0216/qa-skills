# On needsFuse, fuse-dispatch or skip with the existing path?

Type: grilling
Status: open
Blocked by:

## Question

QPO `resumeFromLlmOutput` ignores `needsFuse`, stamps `compiled: true` with no `articlePath`, and `handleCompiled` then fails `compile returned no article bytes`. Collapse articles that already lock `source: qa-plan-orchestrator/<KEY>` trigger same-source fuse. The strategy-knowledge CLI already emits `SPAWN_MANIFEST_FUSE`. This map honors `needsFuse` and does not fail inject. Collapse re-sourcing stays fog.

On `needsFuse`, does Phase 7 emit a fuse dispatch (`SPAWN_MANIFEST_FUSE`) and wait, or skip with `reason: same-source-fuse` and the existing target path? What is `wiki_generation.status` in each case (`compiled` with a path, `skipped`, never `failed` for this reason)? Do not stamp `compiled: true` without a path.

## Comments
