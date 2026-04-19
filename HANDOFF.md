# Handoff Document
*Last updated: 2026-04-18 18:07 GMT+8*

## Goal

Build a comprehensive interactive eval harness that combines automatic retries with manual debugging capabilities. The system should handle orchestrator mode properly, provide phase-specific retry limits (5 for phase4a, 3 for others), and offer full diagnostic tools when automatic retries are exhausted. Ultimate goal: reliable eval benchmarking with comprehensive failure analysis.

**Branch:** `claude/affectionate-almeida-4e9ed9` — PR [#114](https://github.com/xuyin_mstr/qa-skills/pull/114)

---

## Current Progress

### Design Phase - ✅ COMPLETED
- **Comprehensive design specification** written and committed to `/docs/superpowers/specs/2026-04-18-interactive-eval-harness-design.md`
- **Architecture defined** for orchestrator-native integration with interactive debugging
- **Phase-specific retry configuration** specified: 5 rounds for phase4a, 3 rounds for others  
- **Interactive debugging shell** designed with full diagnostic capabilities
- **Comprehensive failure analysis** framework designed with prompt engineering insights

### Root Cause Analysis - ✅ IDENTIFIED  
Core issues with current eval harness:
1. **Orchestrator mode mismatch**: `SPAWN_BRIDGE=orchestrator` emits manifest and exits, but eval expects subprocess to handle agent dispatch
2. **Round file naming bug**: Eval expects sequential `r1.md`, `r2.md`, `r3.md` files but agents only create `r1.md`
3. **No interactive debugging**: When automatic retries fail, no tools for human analysis and intervention
4. **Limited failure analysis**: Current reports lack prompt engineering insights and actionable improvement suggestions

### Implementation Phase - 🔄 READY TO START
- Design approved and documented
- Ready to begin implementation following TDD approach
- Four-phase implementation strategy defined

---

## What Worked

1. **Structured brainstorming approach** - Used superpowers:brainstorming skill to systematically understand requirements and explore solution approaches
2. **Comprehensive design specification** - Created detailed architecture addressing all identified issues
3. **Root cause analysis** - Identified fundamental orchestrator vs subprocess execution mismatch  
4. **Phase-specific retry configuration** - Recognized that phase4a needs more attempts (5) than others (3)
5. **Interactive debugging vision** - Designed shell-based diagnostic tools for human intervention after automatic retries fail

## What Didn't Work

1. **Previous piecemeal fixes** - Manual validation editing and prompt tweaks addressed symptoms rather than architectural issues
2. **Orchestrator mode without proper integration** - SPAWN_BRIDGE=orchestrator conflicts with eval's subprocess execution model  
3. **Single retry limit for all phases** - phase4a needs more attempts due to complexity vs other phases
4. **No human debugging capability** - When automatic retries failed, no systematic way to analyze and intervene
5. **Limited failure analysis** - Reports lacked actionable prompt engineering insights for iterative improvement

---

## Next Steps

### Phase 1: Invoke Writing-Plans Skill
```bash
/superpowers:writing-plans
```
Create detailed TDD implementation plan from the design specification at `/docs/superpowers/specs/2026-04-18-interactive-eval-harness-design.md`

### Phase 2: Core Retry Enhancement (First Implementation Sprint)
1. Extend `lib/roundLoop.mjs` with phase-specific limits Map
2. Implement sequential round file naming (`r1.md`, `r2.md`, `r3.md`, etc.)
3. Update retry configuration to support phase4a=5, others=3
4. Write comprehensive unit tests with deterministic fakes

### Phase 3: Orchestrator Bridge Implementation  
1. Build `lib/orchestratorBridge.mjs` with spawn-resume cycle
2. Implement file-based polling with `.agent_complete` sentinel detection
3. Add timeout handling and failure detection mechanisms
4. Integration tests with real orchestrator workflows

### Phase 4: Interactive Debugging Shell
1. Create `lib/interactiveDebugger.mjs` command framework
2. Implement diagnostic commands: inspect, edit, validate, prompt, retry, analyze  
3. Add session state tracking in `.debug_session.json`
4. Build comprehensive failure analysis engine with prompt engineering insights

### Immediate Action
**Start with:** `/superpowers:writing-plans` to create detailed TDD implementation plan

---

## Key Files & Locations

**Design Specification:**
- `/docs/superpowers/specs/2026-04-18-interactive-eval-harness-design.md` - Complete architectural design (✅ committed)

**Current Eval System (to be enhanced):**
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs` - Main eval harness
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs` - Retry orchestrator (needs extension)
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/retryConfig.mjs` - Phase retry configuration

**New Modules to Implement:**
- `lib/orchestratorBridge.mjs` - Spawn-resume cycle management (new)
- `lib/interactiveDebugger.mjs` - Diagnostic shell (new) 
- `lib/comprehensiveAnalyzer.mjs` - Root cause analysis engine (new)

**Test Coverage Areas:**
- `lib/tests/roundLoop.test.mjs` - Phase-specific retry limits
- `lib/tests/orchestratorBridge.test.mjs` - Spawn-resume integration
- `lib/tests/interactiveDebugger.test.mjs` - Command framework
- `lib/tests/comprehensiveAnalyzer.test.mjs` - Failure analysis

**Eval Command Root:** `skills/qa-plan-orchestrator/` 
**Test Case:** BCIN-7289 (current problematic case for validation)

---

## Context & Notes

- **Worktree branch:** `claude/affectionate-almeida-4e9ed9` — work continues in this isolated environment
- **Node 22 required:** `source "$HOME/.nvm/nvm.sh" && nvm use 22`
- **TDD approach mandated:** All implementation must follow red-green-refactor cycle per CLAUDE.md
- **Design specification complete:** Full architecture documented and committed
- **Implementation strategy:** Four-phase incremental approach with comprehensive test coverage

### Key Design Decisions Made
1. **Hybrid automatic/interactive approach**: 5 rounds for phase4a, 3 for others, then human debugging
2. **Orchestrator-native integration**: Proper spawn-resume cycle with file-based polling
3. **Comprehensive failure analysis**: Root cause reports with prompt engineering insights  
4. **Sequential round files**: Fix `r1.md`, `r2.md`, `r3.md` naming to match eval expectations
5. **Session state preservation**: Track all human debugging actions for report integration

### Critical Success Factors
- Must maintain backward compatibility with existing eval workflows
- Interactive mode should auto-detect terminal vs CI execution context  
- All new functionality requires comprehensive automated test coverage
- Failure analysis must provide actionable improvement suggestions

### Implementation Priority
**Next session should begin with:** `/superpowers:writing-plans` to create detailed TDD implementation plan from the committed design specification.