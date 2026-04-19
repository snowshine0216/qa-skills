# Markdown Sanitizer Usage Guide

## Overview

The `lib/markdown-sanitizer.mjs` module provides secure sanitization functions for preventing markdown table injection attacks. Use these functions when interpolating user-controlled data into markdown tables.

## Security Issue

Job names, URLs, and other data can contain:
- Pipe characters (`|`) that break table structure
- Newline characters that break table rows
- These can be used for injection attacks in markdown tables

## Functions

### `sanitizeTableValue(value)`
Sanitizes a single value for markdown table inclusion.

```javascript
import { sanitizeTableValue } from '../../../lib/markdown-sanitizer.mjs'

const unsafeJobName = 'malicious|job\nname'
const safeJobName = sanitizeTableValue(unsafeJobName)  // → 'maliciousjobname'
```

### `sanitizeForMarkdownTable(...values)`
Sanitizes multiple values at once for table inclusion.

```javascript
import { sanitizeForMarkdownTable } from '../../../lib/markdown-sanitizer.mjs'

const [safeGroup, safeJobName, safeBuildUrl] = sanitizeForMarkdownTable(
  job.group,
  job.jobName,
  job.buildUrl
)
```

## Application in consolidate-reports.mjs

### Before (Vulnerable):
```javascript
job => `| ${job.group} | ${job.jobName} | ${job.buildUrl} | Build in progress — partial analysis |`
```

### After (Secure):
```javascript
import { sanitizeForMarkdownTable } from '../../../lib/markdown-sanitizer.mjs'

job => {
  const [safeGroup, safeJobName, safeBuildUrl] = sanitizeForMarkdownTable(
    job.group,
    job.jobName,
    job.buildUrl
  )
  return `| ${safeGroup} | ${safeJobName} | ${safeBuildUrl} | Build in progress — partial analysis |`
}
```

## Key Locations to Update

In `skills/ci-batch-report/scripts/consolidate-reports.mjs`, apply sanitization to:

1. **Line 51** - Running jobs table:
   ```javascript
   const rows = runningJobs.map(job => {
     const [safeGroup, safeJobName, safeBuildUrl] = sanitizeForMarkdownTable(
       job.group, job.jobName, job.buildUrl
     )
     return `| ${safeGroup} | ${safeJobName} | ${safeBuildUrl} | Build in progress — partial analysis |`
   }).join('\n')
   ```

2. **Line 68** - Aborted jobs table:
   ```javascript
   const rows = abortedJobs.map(job => {
     const [safeGroup, safeJobName, safeBuildUrl] = sanitizeForMarkdownTable(
       job.group, job.jobName, job.buildUrl
     )
     return `| ${safeGroup} | ${safeJobName} | ${safeBuildUrl} | Build aborted — may indicate infra flake |`
   }).join('\n')
   ```

3. **Line 85** - Not found jobs table:
   ```javascript
   const rows = notFoundJobs.map(job => {
     const [safeGroup, safeJobName] = sanitizeForMarkdownTable(
       job.group, job.jobName
     )
     return `| ${safeGroup} | ${safeJobName} | No build found for version ${version} in last 50 builds |`
   }).join('\n')
   ```

4. **Line 102** - Passed jobs table:
   ```javascript
   const rows = passedJobs.map(job => {
     const [safeGroup, safeJobName, safeBuildUrl] = sanitizeForMarkdownTable(
       job.group, job.jobName, job.buildUrl
     )
     return `| ${safeGroup} | ${safeJobName} | ${safeBuildUrl} |`
   }).join('\n')
   ```

5. **Lines 34-37** - Failed job headers (also vulnerable):
   ```javascript
   const [safeGroup, safeJobName, safeCiUrl, safeBuildUrl, safeBaseUrl] = sanitizeForMarkdownTable(
     job.group, 
     job.jobName, 
     job.ciUrl, 
     job.buildUrl, 
     job.baseUrl ?? '—'
   )
   return (
     `### ${safeGroup} / ${safeJobName}\n` +
     `- **CI:** ${safeCiUrl}\n` +
     `- **Build:** ${safeBuildUrl}\n` +
     `- **Base URL:** ${safeBaseUrl}` +
     buildFailuresTable(failures)
   )
   ```

## Benefits

- **Security**: Prevents markdown table injection attacks
- **Robustness**: Handles null/undefined values safely  
- **Performance**: Minimal overhead with pure functions
- **Maintainability**: Centralized sanitization logic
- **Functional**: No mutations, follows project principles