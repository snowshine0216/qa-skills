Verdict: PASS

Subagent: sonnet
Source: /verify (node -e exercise of pure exports)
Entry point exercised: node --input-type=module -e <imports + calls>

Observed behavior:
  - AC1 renderPersistenceProbeBlock() — returned block contains Save-As, scratch, File menu/direct-Save, dirty flag, delete scratch, reload canonical, isolation invariant ("NEVER Save the canonical"). Snippet: `## In-place persistence probe (Phase-2 — dirty-flag / persistence path)\n\n**Isolation invariant:** NEVER Save the canonical dashboard object.`
  - AC2 scenarioPersists() — `true` with `{action:'Save the dashboard'}`, `false` with non-save step, `false` on missing steps (`{}`), `false` on `null`
  - AC3 deriveScratchObjectName / scratchPrefix — `deriveScratchObjectName('/tmp/docs/2026-06-11-phase2','scenario-001',1,'abc123')` → `qa-2026-06-11-phase2-scratch-scenario-001-1-abc123`; special chars sanitized: `'scen 42!'` → `scen-42`; gen=0 and gen=-1 both throw; `scratchPrefix('/tmp/docs/2026-06-11-phase2')` → `qa-2026-06-11-phase2-scratch-`
  - AC4 buildScratchGcCommands() — returns `[['playwright-cli','eval','/* GC: list dashboards; delete all whose name starts with "qa-2026-06-11-phase2-scratch-" */']]`; prefix present; no `-w\d` lane pattern
  - AC5 buildScenarioPrompt() gate — `persistenceProbeEnabled:true` + save step → includes `In-place persistence probe`; `persistenceProbeEnabled` omitted → absent; `persistenceProbeEnabled:true` + non-save step → absent

Failures: none
