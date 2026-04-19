# Schema Validation for QA Skills Artifacts

This module provides TypeScript definitions and runtime validation for artifacts shared between `ci-batch-report` and `analyze-job-report` skills.

## Purpose

Prevent contract drift between skills by:
- Defining clear TypeScript interfaces for artifact structure
- Providing runtime validation that logs warnings without blocking operation
- Ensuring data consistency across skill boundaries

## Files

- **`analyze-job-report.d.ts`** - TypeScript type definitions
- **`schema-validator.mjs`** - Runtime validation functions
- **`index.mjs`** - Public exports and utilities

## Usage

### Basic Validation

```javascript
import { validateMetadata, validateFinalFailures } from 'lib/schemas/index.mjs'

// Validate metadata.json
const metadata = { jobUrl: 'http://ci/job/123', date: '2026-04-19', baseUrl: null }
if (validateMetadata(metadata)) {
  console.log('✓ Valid metadata')
} else {
  console.log('✗ Invalid metadata (warnings logged)')
}

// Validate final-failures.json (tcId, specFile, errorMsg all required)
const failures = [{ tcId: 'TC001', specFile: 'test.spec.js', errorMsg: 'AssertionError' }]
if (validateFinalFailures(failures)) {
  console.log('✓ Valid failures')
}
```

### Path-based Validation

```javascript
import { validateArtifactFromPath } from 'lib/schemas/index.mjs'

// Automatically detect artifact type from filename
const isValid = validateArtifactFromPath('/output/analyze-job-report/run_123/metadata.json', data)
```

### Type-based Validation

```javascript
import { validateArtifact } from 'lib/schemas/index.mjs'

// Explicit artifact type
const isValid = validateArtifact('metadata', metadataObj)
const isValid = validateArtifact('final-failures', failuresArray)
```

### TypeScript Integration

```typescript
import type { JobMetadata, FinalFailures, TestFailure } from 'lib/schemas/analyze-job-report.d.ts'

function processMetadata(metadata: JobMetadata) {
  // TypeScript ensures correct structure
  console.log(`Processing job: ${metadata.jobUrl}`)
}
```

## Artifact Schemas

These mirror the contract enforced by `schema-validator.mjs`. Fields marked
`Required` must be present with the declared type; optional fields may be
omitted, but when present they must satisfy the stated type/shape.

### metadata.json

```typescript
{
  jobUrl: string           // Required: Full Jenkins job URL
  date: string             // Required: Date in YYYY-MM-DD format
  baseUrl: string | null   // Required: Base URL of app under test (null allowed)
}
```

### final-failures.json

```typescript
Array<{
  tcId: string                 // Required: Test case ID
  specFile: string             // Required: Spec file path
  errorMsg: string             // Required: Error message
  spectreUrl?: string          // Optional: Spectre URL for image failures
  verdict?: {                  // Optional: Orchestrator verdict (if present, both fields required)
    verdict: 'false_alarm' | 'real_failure' | 'update_baseline' | 'pending'  // Required
    reason: string                                                           // Required
  }
  images?: {                   // Optional: Image artifacts (if present, all fields required)
    baselineImg: string        // Required
    actualImg: string          // Required
    diffImg: string            // Required
    spectreStatus: string      // Required (e.g. 'ok' | 'error')
  }
}>
```

## Design Principles

- **Non-blocking**: Validation warns but never throws or blocks execution
- **Extensible**: Allows additional properties via `[key: string]: unknown`
- **Pure functions**: No side effects except console warnings
- **Minimal**: Only validates essential contract fields
- **TDD**: Complete test coverage with clear examples

## Integration Points

This schema validation is designed to be integrated into:

1. **analyze-job-report**: Validate artifacts before writing to disk
2. **ci-batch-report**: Validate artifacts when reading from disk
3. **Future skills**: Any skill that consumes these artifact types

Example integration in `ci-batch-report`:

```javascript
import { validateArtifactFromPath } from '../../../lib/schemas/index.mjs'

export function loadMetadata(repoRoot, jobName, buildNumber) {
  // ... existing file loading logic ...
  const data = JSON.parse(raw)
  
  // Validate with warning-only behavior
  validateArtifactFromPath(filePath, data)
  
  return data
}
```