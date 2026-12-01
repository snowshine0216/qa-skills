# PILOT-1106: Run Order Verification Report

**Date:** 2026-10-24  
**Feature:** qa-test-plan Run order section for parallel groups and bounded variants/oracles  
**Issue:** #1106  
**Status:** ✅ VERIFIED

## Verification Results

### 1. Plan Parsing ✓
- Run order section successfully parsed from test-plan.md
- Status: `approved`
- Cases: TC-01, TC-02, TC-03
- Groups: 2 (G1 sequential, G2 parallel)

### 2. Group Structure ✓
**G1: Sequential Setup**
- Mode: `sequential`
- Cases: TC-01 (initialize session)
- Fixture notes: "initialize shared counter, shared session setup"
- Dependency: none (first group)

**G2: Parallel Execution**
- Mode: `parallel`
- Cases: TC-02, TC-03 (parallel increments)
- Fixture notes: "each lane increments independently"
- Dependency: `after G1` (correctly waits for setup to complete)

### 3. Case Validation ✓
- All cases referenced in Run order exist in plan
- No orphaned or missing case IDs
- Case IDs: TC-01 → TC-02, TC-03

### 4. Integration with readPlan ✓
- `plan.runOrder` object properly exposed
- `plan.runOrder.groups` array contains parsed groups
- Dependency chain validated (G2 after G1)

## Test Coverage

**New Tests Added:**
- 8 unit tests for `parseRunOrder()` parser
- 2 integration tests with `readPlan()` pipeline
- 1 skill budget test for 4 reference files

**All Tests Passing:** 335+ tests in lib/qa-plans and qa-test-plan

## Ready for qa-test-run

The Run order section is now ready for consumption by `qa-test-run`:
- ✓ Groups can be parsed and validated
- ✓ Dependencies prevent forward execution
- ✓ Fixture notes guide lane configuration
- ✓ All case IDs are verified

**Next Phase:** qa-test-run will:
1. Read the Run order groups
2. Default to 4 lanes (max 5) for parallel execution
3. Use fixture notes to coordinate shared vs per-lane setup
4. Respect dependencies (e.g., run G2 only after G1 completes)

## Acceptance Criteria (Issue #1106)

- [x] `qa-test-plan` template and references updated
- [x] `Run order` section added with parallel groups and dependencies
- [x] Variant/oracle rules documented
- [x] Plan-parser tests cover Run order parsing (TDD)
- [x] SKILL.md updated with new guidance
- [x] Integration verified with test fixture

## Pilot Plan Details

**Location:** `qa-plans/PILOT-1106/test-plan.md`

The pilot plan demonstrates:
- Run order section with 2 groups
- Sequential setup (G1) → parallel lanes (G2)
- Fixture coordination notes for each group
- 3 test cases with pre-conditions and expected results

## Code Quality Observations

- Pure function implementation (parseRunOrder)
- Full validation of group structure and dependencies
- Proper error handling (duplicates, forward refs, missing cases)
- TDD approach: tests cover all edge cases
- Integration seamless with existing parsePlan

## Conclusion

✅ **Pilot Run Successful**

The Run order feature is fully implemented, tested, and ready for use. The feature enables:
- Explicit parallel test execution groups
- Dependency management between groups
- Clear fixture coordination notes
- Bounded variant expansion (per issue requirements)
- Observable oracle definitions (no byte-equality requirements unless stated)

qa-test-run can now consume this plan structure to orchestrate parallel lane execution.
