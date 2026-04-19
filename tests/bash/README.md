# Bash Testing Infrastructure

This directory contains the bats-core testing framework for testing bash scripts and shell functionality in the qa-skills project.

## Structure

```
tests/bash/
├── helpers/
│   └── test_helper          # Shared test utilities and setup
├── infrastructure.bats      # Tests for the testing infrastructure itself
├── repo_root_detection.bats # Tests for repository root detection robustness
├── error_handling.bats      # Tests for error conditions and edge cases
├── example_helpers.bats     # Example usage of all helper functions
└── README.md               # This file
```

## Running Tests

```bash
# Run all bash tests
npm run test:bash

# Run specific test file
bats tests/bash/infrastructure.bats

# Run with verbose output
bats -v tests/bash/*.bats

# Run all tests (vitest + bats)
npm run test:all
```

## Writing Tests

Create test files with the `.bats` extension:

```bash
#!/usr/bin/env bats

# Load shared helpers
load 'helpers/test_helper'

@test "example test" {
    run echo "hello"
    [ "$status" -eq 0 ]
    [ "$output" = "hello" ]
}
```

## Available Helpers

The `test_helper` file provides robust utilities:

### Environment Variables
- `QA_SKILLS_ROOT`: Repository root (auto-detected via multiple fallback methods)
- `TEST_TEMP_DIR`: Isolated temporary directory for each test
- `ORIGINAL_PWD`: Original working directory before test

### Setup/Teardown
- `setup()`: Creates isolated temp directory, saves original PATH/PWD
- `teardown()`: Cleans up temp directory, restores environment safely

### Execution Helpers
- `run_in_qa_skills_root()`: Execute commands in the repository root
- All commands preserve exit codes and output correctly

### Assertion Helpers (all write errors to stderr)
- `assert_file_exists(file)`: Assert that a file exists
- `assert_directory_exists(dir)`: Assert that a directory exists  
- `assert_success()`: Assert that `$status` is 0
- `assert_failure()`: Assert that `$status` is not 0
- `assert_output_contains(text)`: Assert that `$output` contains text

## Robustness Features

### Repository Root Detection
- **Multiple fallback methods**: git rev-parse, directory walking, relative paths
- **Validation**: Verifies package.json exists and contains qa-skills project name
- **Error handling**: Clear error messages if detection fails

### Test Isolation
- **Temp directories**: Each test gets a unique temporary directory
- **Working directory**: Tests start in temp dir, restored after
- **PATH preservation**: Original PATH saved/restored to prevent pollution
- **Safe cleanup**: Validates temp directories before removal

### Error Handling
- **Consistent messaging**: All errors written to stderr
- **Defensive cleanup**: Handles interrupted tests gracefully
- **Clear diagnostics**: Detailed error messages with context

## Integration with Existing Tests

Bash tests complement the existing vitest test suite:

- `npm test` - runs vitest (JavaScript/Node.js tests)
- `npm run test:bash` - runs bats (bash script tests)  
- `npm run test:all` - runs both test suites

## Test Coverage

Current test files provide coverage for:
- ✅ Basic framework functionality
- ✅ Repository root detection robustness
- ✅ Helper function error conditions
- ✅ Working directory isolation
- ✅ Environment variable handling
- ✅ Git integration within repository context