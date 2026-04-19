# Bash Testing Infrastructure

This directory contains the bash testing infrastructure for qa-skills using bats-core.

## Structure

```
tests/bash/
├── helpers/
│   └── test_helper              # Shared utilities (loaded via `load helpers/test_helper`)
├── error_handling.bats          # Tests for helper error handling and isolation
├── example_helpers.bats         # Example tests demonstrating helper usage
├── infrastructure.bats          # Smoke tests for the bats framework + repo access
├── orchestrator-paths.bats      # Subprocess tests for rca-orchestrator script paths
├── repo_root_detection.bats     # Tests for QA_SKILLS_ROOT detection
└── spawn-manifest.bats          # Unit tests for SPAWN_MANIFEST detection/extraction
```

## Running Tests

### Run all bash tests
```bash
npm run test:bash
```

### Run specific test files
```bash
bats tests/bash/infrastructure.bats
bats tests/bash/error_handling.bats
```

### Run tests with verbose (TAP) output
```bash
bats -t tests/bash/*.bats
```

## Writing Tests

### Basic Test Structure

```bash
#!/usr/bin/env bats
# Description of test file

# Load shared helpers (no .bash extension — bats resolves this via BATS_LIB_PATH)
load helpers/test_helper

@test "test description" {
    run some_command
    [ "$status" -eq 0 ]
    [[ "$output" == *"expected"* ]]
}
```

### Using Helper Functions

```bash
load helpers/test_helper

@test "example using helpers" {
    # Set up a named isolated test directory (exports $TEST_DIR)
    setup_test_dir "my_test"

    # Create a file inside the isolated dir
    echo "test content" > "$TEST_DIR/test.txt"

    # Assertions
    assert_file_exists "$TEST_DIR/test.txt"
    assert_directory_exists "$TEST_DIR"

    # Tear down
    cleanup_test_dir
}
```

> Note: `setup()`/`teardown()` in the helper already create and remove a per-test
> `$TEST_TEMP_DIR` for isolation. `setup_test_dir`/`cleanup_test_dir` are an
> additional, named scratch directory used by orchestrator tests that need a
> stable label.

## Helper Reference (`helpers/test_helper`)

### Environment
- `QA_SKILLS_ROOT` — exported on load; path to the qa-skills repo root.
- `TEST_TEMP_DIR` — per-test temp dir, created in `setup()`, removed in `teardown()`.
- `ORIGINAL_PWD`, `ORIGINAL_PATH` — saved before the test starts so teardown can restore.

### Directory management
- `setup_test_dir [name]` — create a named isolated dir and export `$TEST_DIR`.
- `cleanup_test_dir` — remove `$TEST_DIR` (only under `/tmp`, `/var/folders`, or `$TMPDIR`).
- `run_in_qa_skills_root "<cmd>"` — run a command with cwd at `$QA_SKILLS_ROOT` via bats' `run`.

### Assertions
- `assert_file_exists <path>`
- `assert_directory_exists <path>`
- `assert_command_exists <command>` — fails if the command is not on `$PATH`.
- `assert_success` — expects `$status == 0` after a `run` call.
- `assert_failure` — expects `$status != 0` after a `run` call.
- `assert_output_contains <text>` — greps the captured `$output` from the last `run`.

### Gotcha: `assert_output_contains` on failure cases
The helper reads the parent shell's `$output`, so wrapping it in `run` breaks
the check. For "should NOT contain" use negation:

```bash
run some_command_that_succeeds
! assert_output_contains "nonexistent"
```

## Integration with Existing Tests

This bash suite complements the existing vitest setup:

- JavaScript/Node.js logic: vitest via `npm run test:vitest`
- Bash scripts: bats via `npm run test:bash`
- Both together: `npm test`

## Best Practices

1. **Isolation** — use `setup_test_dir` (or rely on the auto `$TEST_TEMP_DIR`) so tests never write into the repo.
2. **Cleanup** — always call `cleanup_test_dir` at the end of tests that use `setup_test_dir`.
3. **Assertions** — prefer the helper assertions for clearer failure messages over bare `[ ... ]` tests where applicable.
4. **Subprocess execution** — bats' `run` captures `$status`/`$output`; call helpers that read `$output` directly (not via `run`).
5. **Descriptive names** — `@test "..."` should describe the behavior under test, not the mechanics.
