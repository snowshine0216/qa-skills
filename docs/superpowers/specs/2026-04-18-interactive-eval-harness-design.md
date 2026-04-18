# Interactive Eval Harness with Orchestrator Integration — Design

*Status: Draft · Date: 2026-04-18 · Issue: Eval harness retry loop issues and interactive debugging workflow*

## 1. Problem Statement

The current eval harness (`benchmarks/qa-plan-v2/run-eval.mjs`) has several critical limitations that block comprehensive testing and debugging:

1. **Orchestrator Mode Mismatch**: `SPAWN_BRIDGE=orchestrator` emits a manifest and exits, but the eval expects subprocess to handle agent dispatch, causing eval failures
2. **Insufficient Retry Logic**: Phase failures abort entire benchmarks even when issues are transient (agent luck, not prompt regression)
3. **Limited Debugging Capability**: No interactive analysis when retries are exhausted, making root cause analysis manual and time-consuming
4. **Round File Naming Issues**: Eval expects sequential round files (`r1.md`, `r2.md`, etc.) but agents only create `r1.md`

**Evidence from BCIN-7289 wet-run**:
- 183 scenarios generated (healthy prompt)
- P0/P1/P2/P3 distribution 41/100/37/5 (correct logic)
- Failed at phase4a due to missing heading and banned phrase usage (agent execution variance, not prompt bug)

## 2. Goals

### Primary Goals
1. **Phase-specific retry limits**: phase4a gets 5 rounds, others get 3 rounds before failure
2. **Orchestrator-native integration**: Proper spawn-resume cycles with Claude handling agent dispatch
3. **Interactive debugging shell**: Full diagnostic capabilities when automatic retries are exhausted
4. **Comprehensive failure analysis**: Root cause reports with prompt engineering insights and human session data
5. **Sequential round file creation**: Properly generate `r1.md`, `r2.md`, `r3.md`, `r4.md`, `r5.md` as expected by eval system

### Secondary Goals
- Maintain backward compatibility with existing eval workflows
- Preserve benchmark scoring methodology 
- Support both interactive terminal and CI execution contexts
- Generate actionable improvement suggestions for prompts and harness

## 3. Architecture Overview

### Core System Design
**Enhanced retry loop** with orchestrator-native spawn-resume cycles and an **interactive debugging shell** that activates after automatic retries are exhausted.

### Key Modules
```
lib/
├── roundLoop.mjs           # Enhanced with phase-specific limits
├── orchestratorBridge.mjs  # Spawn-resume cycle management
├── interactiveDebugger.mjs # Full diagnostic shell
└── comprehensiveAnalyzer.mjs # Root cause analysis engine
```

## 4. Phase-Specific Retry Configuration

### Retry Matrix
```
phase4a: 5 rounds    (most complex, needs more attempts)
phase4b: 3 rounds    
phase5a: 3 rounds    
phase5b: 3 rounds    
phase6:  3 rounds    
phase3:  1 round     (no retries, current behavior)
phase7:  1 round     (no retries, current behavior)
```

### Implementation Strategy
- Extend `RETRY_PHASES` from simple Set to Map with phase-specific limits
- Maintain backward compatibility with `MAX_PHASE_ROUNDS` as global override
- Add `PHASE_RETRY_LIMITS` constant for configuration management

## 5. Orchestrator Integration Pattern

### Spawn-Resume Cycle
1. **Manifest Creation**: Eval writes spawn manifest to `${runDir}/spawn_manifest.json`
2. **Agent Dispatch**: Eval signals `SPAWN_MANIFEST: ${manifestPath}` and enters polling mode
3. **Agent Execution**: Claude dispatches agent, writes output files
4. **Completion Signaling**: Agent completion marked via `${runDir}/.agent_complete` sentinel file
5. **Validation**: Eval detects completion, validates outputs, proceeds to next round/phase

### Polling Strategy
- **File-based polling** for `.agent_complete` marker
- **Exponential backoff**: 1s → 2s → 4s → 8s → 16s → 30s (max)
- **Configurable timeout**: Default 30 minutes via `AGENT_WAIT_TIMEOUT`
- **Failure detection**: Missing output files or timeout triggers retry logic

### Round File Management
- Each retry creates sequential files: `qa_plan_phase4b_r1.md`, `qa_plan_phase4b_r2.md`, etc.
- Agent manifest specifies exact output filename for current round
- Previous round files preserved for analysis and debugging

## 6. Interactive Debugging Shell

### Activation Trigger
Automatically activates when all automatic retries are exhausted, presenting a command-line interface for comprehensive analysis.

### Core Commands
```bash
inspect           # View failed outputs, validation errors, round history with diffs
edit <file>       # Open output files in editor for manual fixes
validate          # Re-run validators on current files
prompt <phase>    # View/modify prompt templates with engineering hints
retry             # Re-run current phase with modifications
analyze           # Deep-dive validator analysis with structural breakdowns
continue          # Proceed to next phase or exit eval with current state
report            # Generate comprehensive failure analysis
help              # Command reference and usage examples
exit              # Exit interactive mode and generate final report
```

### Session State Management
- Maintains `.debug_session.json` tracking all user actions
- Records successful modifications and their impact
- Captures user observations and hypotheses
- Integrates session data into final failure report

### Advanced Diagnostic Features
- **Diff Analysis**: Side-by-side comparison of expected vs actual output
- **Structural Validation**: Parse tree analysis for format compliance
- **Prompt Engineering Hints**: Specific improvement suggestions based on failure patterns
- **Validator Deep-Dive**: Exact mismatch locations with context
- **Pattern Recognition**: Cross-round failure analysis

## 7. Comprehensive Failure Analysis

### Report Structure
```markdown
# Eval Failure Analysis - [CASE_ID] [PHASE_ID]

## Executive Summary
- Failure type classification (structural, content, format, systemic)
- Root cause hypothesis with confidence level
- Recommended immediate actions

## Round-by-Round Analysis
- Per-round validation failures with timestamps
- Pattern detection across attempts
- Systemic vs random failure identification
- Performance degradation analysis

## Validator Deep-Dive
- Exact mismatch locations with unified diffs
- Structural analysis of output vs expected format
- Missing vs malformed content categorization
- Rule-by-rule validation breakdown

## Prompt Engineering Insights
- Specific prompt weaknesses identified
- Suggested prompt improvements with rationale
- Context/instruction clarity recommendations
- Example-driven enhancement suggestions

## Human Session Insights
[Generated from interactive debugging session data]
- Manual fixes that worked with explanations
- User observations and debugging hypotheses
- Additional context discovered during analysis
- Workflow improvement suggestions
```

### Report Generation
- **Timing**: Generated after interactive session concludes
- **Integration**: Incorporates all session data and user insights
- **Format**: Markdown with structured YAML frontmatter for tooling
- **Storage**: Saved to `${runDir}/eval/comprehensive_failure_analysis.md`

## 8. Implementation Strategy

### Phase 1: Core Retry Enhancement
- Extend `roundLoop.mjs` with phase-specific limits
- Implement sequential round file naming
- Add basic orchestrator integration

### Phase 2: Orchestrator Bridge
- Build `orchestratorBridge.mjs` with spawn-resume cycle
- Implement file-based polling with timeout handling
- Add agent completion detection

### Phase 3: Interactive Shell
- Create `interactiveDebugger.mjs` with command framework
- Implement core diagnostic commands
- Add session state tracking

### Phase 4: Comprehensive Analysis
- Build failure analysis engine
- Add prompt engineering insight generation
- Integrate session data into reports

### Testing Strategy
- Unit tests for each module with deterministic fakes
- Integration tests with real orchestrator workflows
- End-to-end tests with actual failure scenarios
- Interactive shell testing with automated input simulation

## 9. Configuration & Environment

### Required Environment Variables
```bash
MAX_PHASE_ROUNDS=3           # Global override for retry limits
AGENT_WAIT_TIMEOUT=1800000   # 30 minutes in milliseconds
SPAWN_BRIDGE=orchestrator    # Enable orchestrator integration
```

### Optional Configuration
```bash
INTERACTIVE_DEBUG=true       # Force interactive mode even in CI
EVAL_SESSION_DIR=./sessions  # Custom session data storage
PROMPT_HINT_LEVEL=detailed   # verbose|detailed|minimal
```

### Backward Compatibility
- Existing `--dry-run`, `--case`, `--allow-stale` flags preserved
- Non-orchestrator bridges continue to work
- `MAX_PHASE_ROUNDS=1` degrades to current behavior

## 10. Success Criteria

### Functional Requirements
- [ ] Phase4a retries up to 5 rounds, others retry up to 3 rounds
- [ ] Orchestrator mode properly spawns and resumes agents
- [ ] Sequential round files created correctly (`r1.md`, `r2.md`, etc.)
- [ ] Interactive shell provides full diagnostic capabilities
- [ ] Comprehensive failure reports generated with human insights

### Quality Requirements
- [ ] No regression in benchmark scoring methodology
- [ ] Compatible with both terminal and CI execution
- [ ] Session state properly preserved across shell commands
- [ ] Failure analysis includes actionable improvement suggestions
- [ ] All new functionality covered by automated tests

### Performance Requirements
- [ ] Orchestrator polling adds <5s overhead per phase
- [ ] Interactive shell commands respond within 1-2 seconds
- [ ] Failure analysis generation completes within 30 seconds
- [ ] Memory usage remains bounded during long debugging sessions

## 11. Risk Mitigation

### Technical Risks
- **Orchestrator integration complexity**: Phased implementation with fallback modes
- **Interactive shell stability**: Comprehensive error handling and graceful exits
- **Session state corruption**: Atomic writes with backup/recovery mechanisms

### Operational Risks
- **CI compatibility**: Auto-detection of terminal context with override flags
- **User experience**: Comprehensive help system and command validation
- **Data loss**: Session auto-save with manual checkpoint commands

### Migration Risks
- **Backward compatibility**: Feature flags for gradual rollout
- **Training overhead**: Documentation and example workflows
- **Tool integration**: API compatibility for existing eval tooling