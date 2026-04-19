# Bash Testing Infrastructure

This directory contains the bash testing infrastructure for qa-skills using bats-core.

## Structure

```
tests/bash/
├── helpers/
│   ├── test_helper.bash          # Common testing utilities
│   └── qa_skills_helper.bash     # qa-skills specific testing utilities
├── setup.test.bats               # Tests for testing infrastructure setup
├── npm-integration.test.bats     # Tests for npm script integration
├── helpers.test.bats             # Tests for helper functions
└── qa-skills-helpers.test.bats   # Tests for qa-skills specific helpers
```

## Running Tests

### Run all bash tests
```bash
npm run test:bash
```

### Run specific test files
```bash
bats tests/bash/setup.test.bats
bats tests/bash/helpers.test.bats
```

### Run tests with verbose output
```bash
bats -t tests/bash/*.bats
```

## Writing Tests

### Basic Test Structure

```bash
#!/usr/bin/env bats
# Description of test file

# Load helpers if needed
load helpers/test_helper

@test "test description" {
    # Test code here
    run some_command
    [ "$status" -eq 0 ]
    [[ "$output" == *"expected"* ]]
}
```

### Using Helper Functions

#### Basic helpers (from `test_helper.bash`)

```bash
# Load helper functions
load helpers/test_helper

@test "example using basic helpers" {
    # Set up isolated test directory
    setup_test_dir "my_test"
    
    # Create test file
    echo "test content" > "$TEST_DIR/test.txt"
    
    # Use assertion helpers
    assert_file_contains "$TEST_DIR/test.txt" "test"
    assert_directory_exists "$TEST_DIR"
    
    # Clean up
    cleanup_test_dir
}
```

#### qa-skills specific helpers (from `qa_skills_helper.bash`)

```bash
# Load qa-skills helpers (automatically loads basic helpers too)
load helpers/qa_skills_helper

@test "example testing a qa-skills script" {
    # Set up qa-skills environment with mocks
    setup_qa_skills_run_dir "my-skill" "TEST-123"
    setup_qa_skills_mocks
    
    # Test script behavior
    assert_script_exits_with 0 path/to/script.sh
    assert_script_output_contains "expected output" path/to/script.sh
    
    # Clean up
    cleanup_qa_skills_mocks
    cleanup_test_dir
}
```

## Helper Functions Reference

### Basic Helpers (`test_helper.bash`)

- `setup_test_dir(test_name)` - Create isolated test directory
- `cleanup_test_dir()` - Remove test directory
- `assert_command_exists(command)` - Assert command is available
- `assert_file_contains(file, content)` - Assert file contains text
- `assert_directory_exists(directory)` - Assert directory exists
- `setup_qa_skills_env()` - Set test environment variables

### qa-skills Helpers (`qa_skills_helper.bash`)

- `setup_qa_skills_mocks()` - Create mocks for external commands (gh, jq, curl)
- `cleanup_qa_skills_mocks()` - Remove mocks
- `setup_qa_skills_run_dir(skill_name, issue_key)` - Set up qa-skills output structure
- `assert_script_exits_with(exit_code, script_path, ...args)` - Assert script exit code
- `assert_script_output_contains(content, script_path, ...args)` - Assert script output

## Environment Variables

When using qa-skills helpers, these variables are automatically set:

- `QA_SKILLS_TEST_MODE=true` - Indicates test mode
- `NODE_ENV=test` - Node.js test environment
- `SKIP_EXTERNAL_CALLS=true` - Skip external API calls
- `DRY_RUN=true` - Enable dry-run mode
- `ISSUE_KEY` - Set by `setup_qa_skills_run_dir`
- `SKILL_NAME` - Set by `setup_qa_skills_run_dir`
- `OUTPUT_DIR` - Set to qa-skills output directory structure

## Integration with Existing Tests

This bash testing setup complements the existing vitest setup:

- JavaScript/Node.js logic: Use vitest (`npm test`)
- Bash scripts: Use bats (`npm run test:bash`)
- Both can be run independently or together

## Best Practices

1. **Isolation**: Always use `setup_test_dir` for test isolation
2. **Cleanup**: Always call cleanup functions in tests
3. **Mocking**: Use qa-skills mocks for external commands
4. **Assertions**: Use helper assertions for better error messages
5. **Test naming**: Use descriptive test names that explain the behavior being tested