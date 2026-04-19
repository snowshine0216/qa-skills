# QA Skills: Orchestrator Loop, Jenkins Skill, and CI-Batch-Report Fixes

**Date:** 2026-04-19  
**Status:** Approved  
**Priority:** P2 (orchestrator/jenkins), P3 (ci-batch-report)  

## Overview

This design addresses three critical areas in the qa-skills codebase identified in TODOS.md:
1. **Orchestrator Loop (Multi-skill)** - Missing bash integration tests and manual sync overhead
2. **Jenkins Skill** - Untested manifest spawn flow after v0.3.4 refactor  
3. **CI-Batch-Report** - Security vulnerabilities and contract gaps

## Problem Statement

### Orchestrator Loop Issues
- **Zero test coverage** for critical orchestrator paths in bash scripts
- **Manual sync burden** between `.claude/skills/` and `.github/skills/` directories
- **Regression risk** - orchestrator failures only surface when Claude uses orchestrator mode

### Jenkins Skill Issues  
- **Untested pipeline** - manifest-based spawn refactor removed `callBridgeVision` but left analyze → image pair → runFromManifest flow without test coverage
- **Production-only failure detection** - wiring regressions would only surface in live Jenkins runs

### CI-Batch-Report Issues
- **Security vulnerability** - markdown table injection via job names containing `|` or newlines
- **Contract drift risk** - no shared schema between `ci-batch-report` and `analyze-job-report` artifacts
- **Inefficient concurrency** - fixed batch-of-5 waits for entire batch instead of sliding window

## Architecture

### Testing Infrastructure
**New bash testing framework using bats-core:**
- Minimal setup, TAP-compliant output
- Integrates with existing vitest via sequential test wrappers
- Real subprocess execution with controlled fixtures
- Isolation via temp directories and env var overrides

### Component 1: Orchestrator Loop Testing & Automation

**Bash Integration Tests Target Paths:**
1. `skills/rca/scripts/phase3_generate_rcas.sh --post` handler
2. `skills/rca-orchestrator/scripts/run.sh` SPAWN_MANIFEST detection
3. `skills/qa-summary/scripts/orchestrate.sh` SPAWN_BRIDGE branching

**Sync Automation:**
- Script to diff and copy diverged files between skill directories
- Makefile target for easy developer workflow
- Git pre-commit hook consideration for enforcement

### Component 2: Jenkins Skill Integration Testing

**Pipeline Test Coverage:**
```
analyze.mjs → buildImagePairRequest → runFromManifest
```

**Test Strategy:**
- Controlled Jenkins API fixtures (real JSON responses)
- Mock image downloads with test fixture images  
- Use `TEST_SPAWN_OUTPUT_MODE=materialize` for deterministic outputs
- Verify complete pipeline without LLM API calls

### Component 3: CI-Batch-Report Security & Contracts

**Security Hardening:**
- Sanitization function for markdown table values
- Strip `|` and newline characters from job names, URLs, tcIds
- Apply at interpolation boundaries in `consolidate-reports.mjs`

**Contract Definition:**
- JSDoc type definitions for cross-skill artifacts
- Schema validation helpers in `lib/schemas/`
- Runtime validation for `metadata.json` and `final-failures.json`

**Concurrency Optimization:**
- Replace batch-of-5 with sliding semaphore pattern
- Start next job as soon as slot opens vs waiting for entire batch
- Maintain concurrency cap while maximizing throughput

## Implementation Structure

```
qa-skills/
├── tests/
│   ├── bash/                          # NEW: bats-core test directory
│   │   ├── orchestrator-paths.bats    # RCA/QA-summary orchestration tests
│   │   ├── spawn-manifest.bats        # SPAWN_MANIFEST detection tests
│   │   └── helpers/                   # Shared test utilities
│   └── integration/
│       └── jenkins-manifest-flow.test.mjs  # NEW: Jenkins pipeline test
├── lib/
│   ├── schemas/                       # NEW: Cross-skill contracts
│   │   ├── analyze-job-report.d.ts   # Types for metadata/final-failures
│   │   ├── schema-validator.mjs      # Runtime validation helpers
│   │   └── index.mjs                 # Export all schemas
│   └── markdown-sanitizer.mjs        # NEW: Table injection prevention
├── scripts/
│   └── sync-skills.sh                # NEW: .claude ↔ .github automation
├── Makefile                          # NEW: Developer workflow targets
└── skills/ci-batch-report/scripts/
    ├── consolidate-reports.mjs       # MODIFIED: Add sanitization
    └── orchestrate.mjs               # MODIFIED: Sliding concurrency
```

## Data Flow

### Orchestrator Testing Flow
```
Test Runner → Temp Environment Setup → Real Subprocess Call → Fixture Validation
```

### Jenkins Pipeline Testing Flow  
```
Mock Jenkins API → Real analyze.mjs → Mock Image Download → Manifest Generation → Output Validation
```

### CI-Batch Security Flow
```
Raw Job Data → Sanitization → Table Generation → Report Output
```

## Error Handling

### Test Isolation
- Each bash test uses isolated temp directory via `mkdtempSync`
- Environment variable overrides prevent cross-test contamination
- Cleanup hooks ensure no test artifacts persist

### Graceful Degradation
- Schema validation failures log warnings but don't block operation
- Sanitization applied defensively - strips problematic characters vs failing
- Concurrency falls back to original batch-of-5 if semaphore setup fails

### Monitoring & Observability
- Test coverage reports include new bash test paths
- Schema validation metrics track contract compliance
- Performance metrics for concurrency improvements

## Success Criteria

### Orchestrator Loop
- ✅ Bash tests cover all three identified orchestrator paths
- ✅ Sync script eliminates manual directory maintenance
- ✅ Tests run in CI and catch regressions before production

### Jenkins Skill  
- ✅ Integration test exercises full manifest spawn pipeline
- ✅ Test uses `materialize` mode for fast, deterministic execution
- ✅ Wiring regressions caught at test time vs production

### CI-Batch-Report
- ✅ Markdown injection attacks blocked by sanitization
- ✅ Schema validation prevents contract drift
- ✅ Concurrency improvements measurably reduce batch execution time

## Risk Mitigation

### Test Framework Risk
- **Risk:** bats-core dependency adds complexity
- **Mitigation:** Lightweight, well-maintained framework with escape hatch to homegrown testing

### Performance Risk  
- **Risk:** Integration tests slow down CI
- **Mitigation:** Use mocks and fixtures, run tests in parallel where possible

### Contract Risk
- **Risk:** Schema validation adds runtime overhead
- **Mitigation:** Make validation optional via env flag, focus on development/test environments

## Dependencies

### External
- `bats-core` npm package for bash testing
- No additional runtime dependencies

### Internal  
- Existing `TEST_SPAWN_OUTPUT_MODE=materialize` functionality
- Current fixture and mock infrastructure
- Existing vitest setup and CI pipeline

## Rollout Plan

### Phase 1: Infrastructure Setup
1. Add bats-core dependency and test structure
2. Create lib/schemas/ and markdown sanitizer
3. Build sync-skills.sh automation script

### Phase 2: Test Implementation  
1. Write orchestrator bash tests with real subprocess calls
2. Add Jenkins pipeline integration test
3. Add security and schema validation tests

### Phase 3: Security & Performance
1. Apply sanitization to consolidate-reports.mjs
2. Implement sliding window concurrency
3. Add schema validation to artifact readers

### Phase 4: Integration & Validation
1. Wire bash tests into npm test suite
2. Validate all tests pass in CI
3. Measure performance improvements

## Future Considerations

### Expansion Opportunities
- Apply bash testing pattern to other skills with shell scripts
- Extend schema validation to additional cross-skill interfaces
- Performance monitoring for all concurrent operations

### Maintenance
- Regular bats-core version updates
- Schema evolution process as artifacts change
- Sync script monitoring for directory drift detection