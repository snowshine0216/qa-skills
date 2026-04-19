#!/bin/bash

# Run all tests for the qa-skills project
# Combines vitest (JavaScript/Node.js tests) and bats (bash tests)

set -e

echo "Running qa-skills test suite..."
echo

echo "🧪 Running JavaScript/Node.js tests (vitest)..."
npm test

echo
echo "🐚 Running bash tests (bats)..."
npm run test:bash

echo
echo "✅ All tests completed successfully!"