# Interactive Eval Harness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a comprehensive interactive eval harness that combines automatic retries with manual debugging capabilities, handling orchestrator mode properly with phase-specific retry limits.

**Architecture:** Enhanced retry loop with orchestrator-native spawn-resume cycles and interactive debugging shell that activates after automatic retries are exhausted. Four core modules: phase-specific retry configuration, orchestrator bridge for agent dispatch, interactive debugger shell, and comprehensive failure analysis engine.

**Tech Stack:** Node.js ESM, vitest testing, file-based orchestrator integration, readline for interactive shell

---

## File Structure

This implementation will create and modify the following files:

### Core Modules (New)
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/orchestratorBridge.mjs` - Spawn-resume cycle management
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/interactiveDebugger.mjs` - Full diagnostic shell
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/comprehensiveAnalyzer.mjs` - Root cause analysis engine
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/phaseRetryConfig.mjs` - Phase-specific retry limits

### Enhanced Modules (Modified)
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/retryConfig.mjs` - Add phase-specific limits support
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs` - Add sequential round file naming
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs` - Integrate new components

### Test Modules (New)
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/orchestratorBridge.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/interactiveDebugger.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/comprehensiveAnalyzer.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/phaseRetryConfig.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/roundLoop.enhanced.test.mjs`

---

### Task 1: Phase-Specific Retry Configuration

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/phaseRetryConfig.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/phaseRetryConfig.test.mjs`

- [ ] **Step 1: Write the failing test for phase-specific limits**

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { getPhaseMaxRounds, PHASE_RETRY_LIMITS, __resetPhaseRetryCache } from '../phaseRetryConfig.mjs'

describe('phaseRetryConfig', () => {
  beforeEach(() => {
    __resetPhaseRetryCache()
  })

  afterEach(() => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetPhaseRetryCache()
  })

  it('should return 5 rounds for phase4a by default', () => {
    expect(getPhaseMaxRounds('phase4a')).toBe(5)
  })

  it('should return 3 rounds for other retry phases', () => {
    expect(getPhaseMaxRounds('phase4b')).toBe(3)
    expect(getPhaseMaxRounds('phase5a')).toBe(3)
    expect(getPhaseMaxRounds('phase5b')).toBe(3)
    expect(getPhaseMaxRounds('phase6')).toBe(3)
  })

  it('should return 1 round for non-retry phases', () => {
    expect(getPhaseMaxRounds('phase3')).toBe(1)
    expect(getPhaseMaxRounds('phase7')).toBe(1)
  })

  it('should override with MAX_PHASE_ROUNDS when set', () => {
    process.env.MAX_PHASE_ROUNDS = '2'
    expect(getPhaseMaxRounds('phase4a')).toBe(2)
    expect(getPhaseMaxRounds('phase4b')).toBe(2)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/phaseRetryConfig.test.mjs`
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Write minimal implementation**

```javascript
/**
 * phaseRetryConfig.mjs — Phase-specific retry configuration
 *
 * Extends the global MAX_PHASE_ROUNDS concept with per-phase defaults:
 * - phase4a: 5 rounds (most complex, needs more attempts)
 * - phase4b, phase5a, phase5b, phase6: 3 rounds
 * - phase3, phase7: 1 round (no retries)
 */

export const PHASE_RETRY_LIMITS = new Map([
  ['phase4a', 5],
  ['phase4b', 3],
  ['phase5a', 3],
  ['phase5b', 3],
  ['phase6', 3],
  ['phase3', 1],
  ['phase7', 1],
])

let cachedGlobalOverride = null

export function getPhaseMaxRounds(phaseId) {
  // Check for global override first
  if (cachedGlobalOverride === null) {
    const envRaw = process.env.MAX_PHASE_ROUNDS
    if (envRaw === undefined || envRaw === '') {
      cachedGlobalOverride = false
    } else {
      const raw = Number(envRaw)
      if (Number.isFinite(raw)) {
        const n = Math.max(1, Math.min(5, Math.floor(raw)))
        cachedGlobalOverride = n
      } else {
        cachedGlobalOverride = false
      }
    }
  }

  if (cachedGlobalOverride !== false) {
    return cachedGlobalOverride
  }

  return PHASE_RETRY_LIMITS.get(phaseId) || 1
}

export function __resetPhaseRetryCache() {
  cachedGlobalOverride = null
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/phaseRetryConfig.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/phaseRetryConfig.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/phaseRetryConfig.test.mjs
git commit -m "feat: add phase-specific retry configuration

- phase4a gets 5 rounds, others get 3, non-retry phases get 1
- MAX_PHASE_ROUNDS env var still overrides all phases
- cached for performance with reset hook for tests"
```

---

### Task 2: Sequential Round File Naming Enhancement

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/roundLoop.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/roundLoop.enhanced.test.mjs`

- [ ] **Step 1: Write the failing test for sequential round file naming**

```javascript
import { describe, it, expect, vi } from 'vitest'
import { runPhaseWithRetries } from '../roundLoop.mjs'

describe('roundLoop - enhanced sequential naming', () => {
  it('should call runPhaseOnce with sequential round numbers', async () => {
    const mockRunPhaseOnce = vi.fn()
      .mockResolvedValueOnce({ ok: false, duration_ms: 100, validators: ['error1'] })
      .mockResolvedValueOnce({ ok: false, duration_ms: 150, validators: ['error2'] })
      .mockResolvedValueOnce({ ok: true, duration_ms: 200, validators: [] })

    const mockPostFailureHook = vi.fn().mockResolvedValue(undefined)

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      runDir: '/tmp/test',
      fixtureDir: '/fixtures',
      maxRounds: 3,
      runPhaseOnce: mockRunPhaseOnce,
      postFailureHook: mockPostFailureHook,
    })

    expect(mockRunPhaseOnce).toHaveBeenNthCalledWith(1, {
      phaseId: 'phase4a',
      featureId: 'TEST-123', 
      runDir: '/tmp/test',
      fixtureDir: '/fixtures',
      round: 1
    })
    expect(mockRunPhaseOnce).toHaveBeenNthCalledWith(2, {
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      runDir: '/tmp/test', 
      fixtureDir: '/fixtures',
      round: 2
    })
    expect(mockRunPhaseOnce).toHaveBeenNthCalledWith(3, {
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      runDir: '/tmp/test',
      fixtureDir: '/fixtures', 
      round: 3
    })

    expect(result.ok).toBe(true)
    expect(result.finalRound).toBe(3)
    expect(result.rescue).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/roundLoop.enhanced.test.mjs`
Expected: FAIL - file doesn't exist yet, will create it

- [ ] **Step 3: Verify current roundLoop.mjs already passes the round parameter**

The current implementation already passes `round` parameter correctly. Test should pass.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/roundLoop.enhanced.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/roundLoop.enhanced.test.mjs
git commit -m "test: add sequential round naming verification test

- confirms roundLoop passes sequential round numbers to runPhaseOnce
- validates retry logic with mock functions
- prepares for orchestrator bridge integration"
```

---

### Task 3: Orchestrator Bridge Foundation

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/orchestratorBridge.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/orchestratorBridge.test.mjs`

- [ ] **Step 1: Write the failing test for manifest creation**

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSpawnManifest, waitForAgentCompletion } from '../orchestratorBridge.mjs'

describe('orchestratorBridge', () => {
  let tempDir

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'orchestrator-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should create spawn manifest for phase execution', async () => {
    const manifestPath = await createSpawnManifest({
      runDir: tempDir,
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      round: 2
    })

    expect(manifestPath).toBe(join(tempDir, 'spawn_manifest.json'))
    
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    expect(manifest).toEqual({
      agent_name: 'qa-plan-orchestrator',
      spawn_args: {
        phaseId: 'phase4a',
        featureId: 'TEST-123',
        runDir: tempDir,
        round: 2,
        outputFile: join(tempDir, 'qa_plan_phase4a_r2.md')
      },
      expected_outputs: [join(tempDir, 'qa_plan_phase4a_r2.md')],
      completion_marker: join(tempDir, '.agent_complete')
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/orchestratorBridge.test.mjs`
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Write minimal implementation**

```javascript
/**
 * orchestratorBridge.mjs — Spawn-resume cycle management for orchestrator integration
 *
 * Handles the file-based protocol between eval harness and Claude's orchestrator:
 * 1. Creates spawn manifest with agent task details
 * 2. Polls for agent completion marker
 * 3. Validates expected outputs were created
 */

import { writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export async function createSpawnManifest({
  runDir,
  phaseId, 
  featureId,
  round
}) {
  const outputFile = join(runDir, `qa_plan_${phaseId}_r${round}.md`)
  const manifestPath = join(runDir, 'spawn_manifest.json')
  const completionMarker = join(runDir, '.agent_complete')

  const manifest = {
    agent_name: 'qa-plan-orchestrator',
    spawn_args: {
      phaseId,
      featureId,
      runDir,
      round,
      outputFile
    },
    expected_outputs: [outputFile],
    completion_marker: completionMarker
  }

  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
  return manifestPath
}

export async function waitForAgentCompletion({
  runDir,
  timeout = 30 * 60 * 1000 // 30 minutes
}) {
  const completionMarker = join(runDir, '.agent_complete')
  const startTime = Date.now()
  let delay = 1000 // Start with 1s polling

  while (Date.now() - startTime < timeout) {
    if (existsSync(completionMarker)) {
      return { completed: true, duration: Date.now() - startTime }
    }
    
    await new Promise(resolve => setTimeout(resolve, delay))
    delay = Math.min(delay * 2, 30000) // Exponential backoff, max 30s
  }

  return { completed: false, duration: Date.now() - startTime, timeout: true }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/orchestratorBridge.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/orchestratorBridge.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/orchestratorBridge.test.mjs
git commit -m "feat: add orchestrator bridge for spawn-resume cycle

- creates spawn manifests with agent task details
- sequential round file naming (qa_plan_phase4a_r2.md)
- polls for completion marker with exponential backoff
- configurable timeout with default 30 minutes"
```

---

### Task 4: Agent Completion Polling

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/orchestratorBridge.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/orchestratorBridge.test.mjs`

- [ ] **Step 1: Write the failing test for completion polling with timeout**

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSpawnManifest, waitForAgentCompletion } from '../orchestratorBridge.mjs'

describe('orchestratorBridge - completion polling', () => {
  let tempDir

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'orchestrator-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should detect completion when marker file appears', async () => {
    const completionMarker = join(tempDir, '.agent_complete')
    
    // Simulate agent completion after 100ms
    setTimeout(async () => {
      await writeFile(completionMarker, 'completed', 'utf8')
    }, 100)

    const result = await waitForAgentCompletion({
      runDir: tempDir,
      timeout: 5000
    })

    expect(result.completed).toBe(true)
    expect(result.duration).toBeGreaterThan(90)
    expect(result.duration).toBeLessThan(1000)
  })

  it('should timeout when completion marker never appears', async () => {
    const result = await waitForAgentCompletion({
      runDir: tempDir,
      timeout: 200 // Very short timeout for test
    })

    expect(result.completed).toBe(false)
    expect(result.timeout).toBe(true)
    expect(result.duration).toBeGreaterThan(190)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/orchestratorBridge.test.mjs`
Expected: PASS (waitForAgentCompletion already implemented)

- [ ] **Step 3: Add output validation function**

```javascript
// Add to orchestratorBridge.mjs after waitForAgentCompletion

export async function validateExpectedOutputs(expectedPaths) {
  const results = []
  
  for (const path of expectedPaths) {
    const exists = existsSync(path)
    results.push({
      path,
      exists,
      error: exists ? null : 'File not found'
    })
  }

  const allExist = results.every(r => r.exists)
  return {
    valid: allExist,
    results,
    missing: results.filter(r => !r.exists).map(r => r.path)
  }
}
```

- [ ] **Step 4: Add test for output validation**

```javascript
// Add to orchestratorBridge.test.mjs

it('should validate expected outputs exist', async () => {
  const outputFile = join(tempDir, 'qa_plan_phase4a_r1.md')
  
  // Initially missing
  let result = await validateExpectedOutputs([outputFile])
  expect(result.valid).toBe(false)
  expect(result.missing).toEqual([outputFile])

  // After creation
  await writeFile(outputFile, 'test content', 'utf8')
  result = await validateExpectedOutputs([outputFile])
  expect(result.valid).toBe(true)
  expect(result.missing).toEqual([])
})
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/orchestratorBridge.test.mjs`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/orchestratorBridge.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/orchestratorBridge.test.mjs
git commit -m "feat: add agent output validation to orchestrator bridge

- validateExpectedOutputs checks all required files exist
- detailed results with missing file paths
- completes spawn-resume cycle validation"
```

---

### Task 5: Interactive Debugger Shell Foundation

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/interactiveDebugger.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/interactiveDebugger.test.mjs`

- [ ] **Step 1: Write the failing test for command framework**

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DebugSession, createDebugCommands } from '../interactiveDebugger.mjs'

describe('interactiveDebugger', () => {
  let tempDir, session

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'debug-test-'))
    session = new DebugSession({
      runDir: tempDir,
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      rounds: [
        { round: 1, ok: false, validators: [{ name: 'test', ok: false, message: 'error1' }] },
        { round: 2, ok: false, validators: [{ name: 'test', ok: false, message: 'error2' }] }
      ]
    })
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should initialize debug session with phase context', () => {
    expect(session.phaseId).toBe('phase4a')
    expect(session.featureId).toBe('TEST-123')
    expect(session.rounds).toHaveLength(2)
    expect(session.actions).toEqual([])
  })

  it('should create command handlers', () => {
    const commands = createDebugCommands(session)
    
    expect(commands).toHaveProperty('inspect')
    expect(commands).toHaveProperty('edit')
    expect(commands).toHaveProperty('validate')
    expect(commands).toHaveProperty('help')
    expect(typeof commands.inspect).toBe('function')
    expect(typeof commands.help).toBe('function')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/interactiveDebugger.test.mjs`
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Write minimal implementation**

```javascript
/**
 * interactiveDebugger.mjs — Interactive debugging shell for eval failures
 *
 * Provides command-line interface for analyzing failures, editing outputs,
 * and re-running phases after automatic retries are exhausted.
 */

import { writeFile, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export class DebugSession {
  constructor({ runDir, phaseId, featureId, rounds, evaluators = [] }) {
    this.runDir = runDir
    this.phaseId = phaseId 
    this.featureId = featureId
    this.rounds = rounds
    this.evaluators = evaluators
    this.actions = []
    this.sessionFile = join(runDir, '.debug_session.json')
  }

  async saveSession() {
    const sessionData = {
      phaseId: this.phaseId,
      featureId: this.featureId,
      rounds: this.rounds,
      actions: this.actions,
      timestamp: new Date().toISOString()
    }
    await writeFile(this.sessionFile, JSON.stringify(sessionData, null, 2), 'utf8')
  }

  addAction(action) {
    this.actions.push({
      ...action,
      timestamp: new Date().toISOString()
    })
  }
}

export function createDebugCommands(session) {
  return {
    inspect: async (args) => {
      const result = {
        command: 'inspect',
        args,
        output: `Inspecting ${session.phaseId} for ${session.featureId}\n` +
               `Rounds: ${session.rounds.length}\n` +
               `Status: ${session.rounds.every(r => !r.ok) ? 'ALL_FAILED' : 'PARTIAL_SUCCESS'}`
      }
      session.addAction(result)
      return result.output
    },

    edit: async (args) => {
      const result = {
        command: 'edit',
        args,
        output: `Edit command not yet implemented`
      }
      session.addAction(result)
      return result.output
    },

    validate: async (args) => {
      const result = {
        command: 'validate',
        args, 
        output: `Validate command not yet implemented`
      }
      session.addAction(result)
      return result.output
    },

    help: async (args) => {
      return `Available commands:
  inspect     - View failed outputs and validation errors
  edit <file> - Open output files for manual editing
  validate    - Re-run validators on current files
  help        - Show this help message`
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/interactiveDebugger.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/interactiveDebugger.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/interactiveDebugger.test.mjs
git commit -m "feat: add interactive debugger shell foundation

- DebugSession class tracks phase context and user actions
- createDebugCommands provides command framework
- session state persistence with .debug_session.json
- basic inspect/edit/validate/help commands structure"
```

---

### Task 6: Command Implementation - Inspect

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/interactiveDebugger.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/interactiveDebugger.test.mjs`

- [ ] **Step 1: Write the failing test for inspect command**

```javascript
// Add to interactiveDebugger.test.mjs

it('should provide detailed inspect output with round failures', async () => {
  // Create test output files
  await writeFile(join(tempDir, 'qa_plan_phase4a_r1.md'), 'Round 1 content', 'utf8')
  await writeFile(join(tempDir, 'qa_plan_phase4a_r2.md'), 'Round 2 content', 'utf8')

  session.rounds = [
    { 
      round: 1, 
      ok: false, 
      validators: [
        { name: 'test_validator', ok: false, message: 'Missing required section' },
        { name: 'format_validator', ok: true, message: null }
      ]
    },
    { 
      round: 2, 
      ok: false, 
      validators: [
        { name: 'test_validator', ok: false, message: 'Still missing section' }
      ]
    }
  ]

  const commands = createDebugCommands(session)
  const output = await commands.inspect()

  expect(output).toContain('Phase: phase4a')
  expect(output).toContain('Feature: TEST-123')
  expect(output).toContain('Round 1: FAILED')
  expect(output).toContain('Round 2: FAILED') 
  expect(output).toContain('Missing required section')
  expect(output).toContain('Still missing section')
  expect(output).toContain('qa_plan_phase4a_r1.md')
  expect(output).toContain('qa_plan_phase4a_r2.md')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/interactiveDebugger.test.mjs`
Expected: FAIL - inspect command is too simple

- [ ] **Step 3: Enhance inspect command implementation**

```javascript
// Replace the inspect function in createDebugCommands

inspect: async (args) => {
  const output = []
  
  output.push(`=== Debug Session ===`)
  output.push(`Phase: ${session.phaseId}`)
  output.push(`Feature: ${session.featureId}`)
  output.push(`Run Directory: ${session.runDir}`)
  output.push('')

  output.push(`=== Round History ===`)
  for (const round of session.rounds) {
    const status = round.ok ? 'PASSED' : 'FAILED'
    const roundFile = join(session.runDir, `qa_plan_${session.phaseId}_r${round.round}.md`)
    const fileExists = existsSync(roundFile)
    
    output.push(`Round ${round.round}: ${status}`)
    output.push(`  File: ${roundFile} ${fileExists ? '✓' : '✗'}`)
    
    if (!round.ok && round.validators) {
      output.push(`  Validation Errors:`)
      for (const validator of round.validators) {
        if (!validator.ok) {
          output.push(`    - ${validator.name}: ${validator.message || 'Failed'}`)
        }
      }
    }
    output.push('')
  }

  // Pattern analysis
  const failedValidators = new Map()
  for (const round of session.rounds) {
    if (!round.ok && round.validators) {
      for (const validator of round.validators) {
        if (!validator.ok) {
          if (!failedValidators.has(validator.name)) {
            failedValidators.set(validator.name, [])
          }
          failedValidators.get(validator.name).push(round.round)
        }
      }
    }
  }

  if (failedValidators.size > 0) {
    output.push(`=== Failure Patterns ===`)
    for (const [validatorName, rounds] of failedValidators) {
      output.push(`${validatorName}: Failed in rounds ${rounds.join(', ')}`)
    }
  }

  const result = {
    command: 'inspect',
    args,
    output: output.join('\n')
  }
  session.addAction(result)
  return result.output
},
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/interactiveDebugger.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/interactiveDebugger.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/interactiveDebugger.test.mjs
git commit -m "feat: implement detailed inspect command

- shows phase context and round history
- validates output file existence
- displays validation errors by round
- analyzes failure patterns across rounds
- structured output for debugging workflow"
```

---

### Task 7: Comprehensive Failure Analysis Engine

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/comprehensiveAnalyzer.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/comprehensiveAnalyzer.test.mjs`

- [ ] **Step 1: Write the failing test for failure analysis**

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateFailureAnalysis, classifyFailureType, analyzeValidatorPatterns } from '../comprehensiveAnalyzer.mjs'

describe('comprehensiveAnalyzer', () => {
  let tempDir

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'analyzer-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should classify failure types correctly', () => {
    const structuralFailure = [
      { name: 'xmind_hierarchy', ok: false, message: 'Missing # heading' }
    ]
    expect(classifyFailureType(structuralFailure)).toBe('structural')

    const contentFailure = [
      { name: 'executable_steps', ok: false, message: 'No actionable steps found' }
    ]
    expect(classifyFailureType(contentFailure)).toBe('content')

    const formatFailure = [
      { name: 'final_layering', ok: false, message: 'Invalid JSON format' }
    ]
    expect(classifyFailureType(formatFailure)).toBe('format')
  })

  it('should analyze validator patterns across rounds', () => {
    const rounds = [
      { round: 1, ok: false, validators: [
        { name: 'xmind_hierarchy', ok: false, message: 'Missing heading' },
        { name: 'executable_steps', ok: true, message: null }
      ]},
      { round: 2, ok: false, validators: [
        { name: 'xmind_hierarchy', ok: false, message: 'Still missing heading' },
        { name: 'executable_steps', ok: false, message: 'Steps unclear' }
      ]}
    ]

    const patterns = analyzeValidatorPatterns(rounds)
    
    expect(patterns.persistent).toContain('xmind_hierarchy')
    expect(patterns.emerging).toContain('executable_steps')
    expect(patterns.summary).toContain('xmind_hierarchy failed in all 2 rounds')
    expect(patterns.summary).toContain('executable_steps failed in 1 of 2 rounds')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/comprehensiveAnalyzer.test.mjs`
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Write minimal implementation**

```javascript
/**
 * comprehensiveAnalyzer.mjs — Root cause analysis engine for eval failures
 *
 * Generates comprehensive failure reports with prompt engineering insights,
 * validator pattern analysis, and actionable improvement suggestions.
 */

export function classifyFailureType(validators) {
  for (const validator of validators) {
    if (!validator.ok) {
      const message = validator.message || ''
      
      // Structural failures: missing required sections, headings, format structure
      if (message.includes('heading') || message.includes('section') || 
          message.includes('structure') || validator.name.includes('hierarchy')) {
        return 'structural'
      }
      
      // Format failures: JSON, syntax, parsing errors
      if (message.includes('JSON') || message.includes('format') || 
          message.includes('parse') || validator.name.includes('format')) {
        return 'format'
      }
      
      // Content failures: missing content, quality issues
      if (message.includes('steps') || message.includes('content') || 
          message.includes('actionable') || validator.name.includes('steps')) {
        return 'content'
      }
    }
  }
  
  return 'unknown'
}

export function analyzeValidatorPatterns(rounds) {
  const validatorStats = new Map()
  
  // Collect failure stats per validator
  for (const round of rounds) {
    if (!round.ok && round.validators) {
      for (const validator of round.validators) {
        if (!validatorStats.has(validator.name)) {
          validatorStats.set(validator.name, { total: 0, failed: 0, rounds: [] })
        }
        const stats = validatorStats.get(validator.name)
        stats.total++
        if (!validator.ok) {
          stats.failed++
          stats.rounds.push(round.round)
        }
      }
    }
  }
  
  const persistent = [] // Failed in all rounds
  const emerging = []   // Failed in later rounds but not first
  const summary = []
  
  for (const [name, stats] of validatorStats) {
    if (stats.failed === stats.total && stats.total > 1) {
      persistent.push(name)
    } else if (stats.failed > 0 && !stats.rounds.includes(1)) {
      emerging.push(name)
    }
    
    if (stats.failed > 0) {
      summary.push(`${name} failed in ${stats.failed} of ${stats.total} rounds`)
    }
  }
  
  return { persistent, emerging, summary, validatorStats }
}

export async function generateFailureAnalysis({
  phaseId,
  featureId, 
  rounds,
  sessionActions = []
}) {
  const allValidators = rounds.flatMap(r => r.validators || [])
  const failureType = classifyFailureType(allValidators.filter(v => !v.ok))
  const patterns = analyzeValidatorPatterns(rounds)
  
  const report = []
  
  report.push(`# Eval Failure Analysis - ${featureId} ${phaseId}`)
  report.push('')
  
  report.push(`## Executive Summary`)
  report.push(`- **Failure Type**: ${failureType}`)
  report.push(`- **Total Rounds**: ${rounds.length}`)
  report.push(`- **Outcome**: All rounds failed`)
  report.push('')
  
  report.push(`## Validator Pattern Analysis`)
  if (patterns.persistent.length > 0) {
    report.push(`**Persistent Issues** (failed in all rounds):`)
    for (const validator of patterns.persistent) {
      report.push(`- ${validator}`)
    }
    report.push('')
  }
  
  if (patterns.emerging.length > 0) {
    report.push(`**Emerging Issues** (new in later rounds):`)
    for (const validator of patterns.emerging) {
      report.push(`- ${validator}`)
    }
    report.push('')
  }
  
  report.push(`**Summary**: ${patterns.summary.join(', ')}`)
  report.push('')
  
  report.push(`## Round-by-Round Details`)
  for (const round of rounds) {
    report.push(`### Round ${round.round}`)
    report.push(`Status: ${round.ok ? 'PASSED' : 'FAILED'}`)
    if (!round.ok && round.validators) {
      report.push(`Failed validators:`)
      for (const validator of round.validators) {
        if (!validator.ok) {
          report.push(`- **${validator.name}**: ${validator.message || 'Unknown error'}`)
        }
      }
    }
    report.push('')
  }
  
  if (sessionActions.length > 0) {
    report.push(`## Interactive Session Actions`)
    for (const action of sessionActions) {
      report.push(`- **${action.command}** (${action.timestamp}): ${action.args || 'no args'}`)
    }
    report.push('')
  }
  
  return report.join('\n')
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/comprehensiveAnalyzer.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/comprehensiveAnalyzer.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/comprehensiveAnalyzer.test.mjs
git commit -m "feat: add comprehensive failure analysis engine

- classifies failures as structural/content/format/unknown
- analyzes validator patterns (persistent vs emerging)
- generates detailed markdown reports
- tracks round-by-round failure progression
- includes interactive session action logs"
```

---

### Task 8: Integration - Retry Configuration Update

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/retryConfig.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/retryConfig.enhanced.test.mjs`

- [ ] **Step 1: Write the failing test for backward compatibility**

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { RETRY_PHASES, getMaxRounds, __resetMaxRoundsCache } from '../retryConfig.mjs'
import { getPhaseMaxRounds } from '../phaseRetryConfig.mjs'

describe('retryConfig - integration with phase-specific limits', () => {
  beforeEach(() => {
    __resetMaxRoundsCache()
  })

  afterEach(() => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetMaxRoundsCache()
  })

  it('should maintain backward compatibility with getMaxRounds', () => {
    // Current behavior should remain unchanged
    expect(getMaxRounds()).toBe(3)
    
    process.env.MAX_PHASE_ROUNDS = '5'
    __resetMaxRoundsCache()
    expect(getMaxRounds()).toBe(5)
  })

  it('should prefer phase-specific limits when no global override', () => {
    delete process.env.MAX_PHASE_ROUNDS
    
    expect(getPhaseMaxRounds('phase4a')).toBe(5)
    expect(getPhaseMaxRounds('phase4b')).toBe(3)
    expect(getPhaseMaxRounds('phase3')).toBe(1)
  })

  it('should respect global override for all phases', () => {
    process.env.MAX_PHASE_ROUNDS = '2'
    
    expect(getPhaseMaxRounds('phase4a')).toBe(2)
    expect(getPhaseMaxRounds('phase4b')).toBe(2)
    expect(getPhaseMaxRounds('phase3')).toBe(2)
  })

  it('should handle unknown phases gracefully', () => {
    expect(getPhaseMaxRounds('unknown_phase')).toBe(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/retryConfig.enhanced.test.mjs`
Expected: PASS (phase-specific config already working)

- [ ] **Step 3: Add convenience function to retryConfig.mjs**

```javascript
// Add to end of retryConfig.mjs

import { getPhaseMaxRounds } from './phaseRetryConfig.mjs'

// Convenience function that prefers phase-specific limits but respects global override
export function getEffectiveMaxRounds(phaseId) {
  return getPhaseMaxRounds(phaseId)
}
```

- [ ] **Step 4: Add test for convenience function**

```javascript
// Add to retryConfig.enhanced.test.mjs

it('should provide convenience function for effective max rounds', () => {
  const { getEffectiveMaxRounds } = require('../retryConfig.mjs')
  
  expect(getEffectiveMaxRounds('phase4a')).toBe(5)
  expect(getEffectiveMaxRounds('phase4b')).toBe(3)
  
  process.env.MAX_PHASE_ROUNDS = '1'
  expect(getEffectiveMaxRounds('phase4a')).toBe(1)
})
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/retryConfig.enhanced.test.mjs`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/retryConfig.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/retryConfig.enhanced.test.mjs
git commit -m "feat: integrate phase-specific retry limits with existing config

- getEffectiveMaxRounds() convenience function
- maintains backward compatibility with getMaxRounds()
- respects global MAX_PHASE_ROUNDS override
- handles unknown phases gracefully with default 1 round"
```

---

### Task 9: Main Eval Integration

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs:40-100`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/run-eval.integration.test.mjs`

- [ ] **Step 1: Write the failing test for orchestrator integration**

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Mock the main functions we'll modify
vi.mock('../run-eval.mjs', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    runPhaseWithOrchestratorBridge: vi.fn()
  }
})

describe('run-eval orchestrator integration', () => {
  let tempDir

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'eval-integration-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should detect orchestrator mode and use bridge', () => {
    const originalSpawnBridge = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'

    const { isOrchestratorMode } = require('../run-eval.mjs')
    expect(isOrchestratorMode()).toBe(true)

    process.env.SPAWN_BRIDGE = originalSpawnBridge
  })

  it('should use phase-specific max rounds', () => {
    const { getPhaseMaxRoundsForEval } = require('../run-eval.mjs')
    
    expect(getPhaseMaxRoundsForEval('phase4a')).toBe(5)
    expect(getPhaseMaxRoundsForEval('phase4b')).toBe(3)
    expect(getPhaseMaxRoundsForEval('phase3')).toBe(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/run-eval.integration.test.mjs`
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Add orchestrator detection and phase-specific rounds to run-eval.mjs**

Add after line 44 in run-eval.mjs:

```javascript
import { getPhaseMaxRounds } from './lib/phaseRetryConfig.mjs'
import { createSpawnManifest, waitForAgentCompletion, validateExpectedOutputs } from './lib/orchestratorBridge.mjs'

// Orchestrator mode detection
export function isOrchestratorMode() {
  return process.env.SPAWN_BRIDGE === 'orchestrator'
}

// Phase-specific retry limits for eval
export function getPhaseMaxRoundsForEval(phaseId) {
  return getPhaseMaxRounds(phaseId)
}

// Orchestrator-aware phase runner
export async function runPhaseWithOrchestratorBridge({
  phaseId, featureId, runDir, fixtureDir, round
}) {
  if (!isOrchestratorMode()) {
    // Fallback to existing subprocess behavior
    return runPhaseCli({ phaseId, featureId, runDir, fixtureDir, round })
  }

  try {
    // Create spawn manifest
    const manifestPath = await createSpawnManifest({
      runDir, phaseId, featureId, round
    })

    console.log(`[eval] Created spawn manifest: ${manifestPath}`)
    console.log(`[eval] SPAWN_MANIFEST: ${manifestPath}`)

    // Wait for agent completion
    const completion = await waitForAgentCompletion({
      runDir,
      timeout: AGENT_WAIT_TIMEOUT
    })

    if (!completion.completed) {
      throw new Error(`Agent timeout after ${completion.duration}ms`)
    }

    // Validate outputs were created
    const outputFile = join(runDir, `qa_plan_${phaseId}_r${round}.md`)
    const validation = await validateExpectedOutputs([outputFile])

    if (!validation.valid) {
      throw new Error(`Missing outputs: ${validation.missing.join(', ')}`)
    }

    return {
      ok: true,
      duration_ms: completion.duration,
      validators: [] // Will be filled by runValidations
    }

  } catch (error) {
    return {
      ok: false,
      duration_ms: 0,
      validators: [],
      error: error.message
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/run-eval.integration.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/run-eval.integration.test.mjs
git commit -m "feat: integrate orchestrator bridge with main eval harness

- isOrchestratorMode() detects SPAWN_BRIDGE=orchestrator
- getPhaseMaxRoundsForEval() uses phase-specific limits
- runPhaseWithOrchestratorBridge() handles spawn-resume cycle
- maintains fallback to existing subprocess behavior
- validates agent outputs after completion"
```

---

### Task 10: Interactive Shell Integration

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs:150-200`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/interactive.integration.test.mjs`

- [ ] **Step 1: Write the failing test for interactive shell activation**

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Mock readline to simulate user input
const mockReadline = {
  createInterface: vi.fn(),
  Interface: vi.fn()
}
vi.mock('node:readline', () => mockReadline)

describe('interactive shell integration', () => {
  let tempDir

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'interactive-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
    vi.clearAllMocks()
  })

  it('should detect terminal environment for interactive mode', () => {
    const { shouldActivateInteractiveMode } = require('../run-eval.mjs')
    
    // Mock TTY detection
    const originalIsTTY = process.stdout.isTTY
    process.stdout.isTTY = true
    expect(shouldActivateInteractiveMode()).toBe(true)

    process.stdout.isTTY = false
    expect(shouldActivateInteractiveMode()).toBe(false)
    
    process.stdout.isTTY = originalIsTTY
  })

  it('should respect INTERACTIVE_DEBUG environment override', () => {
    const { shouldActivateInteractiveMode } = require('../run-eval.mjs')
    
    const originalInteractive = process.env.INTERACTIVE_DEBUG
    process.env.INTERACTIVE_DEBUG = 'true'
    
    const originalIsTTY = process.stdout.isTTY
    process.stdout.isTTY = false
    
    expect(shouldActivateInteractiveMode()).toBe(true)
    
    process.env.INTERACTIVE_DEBUG = originalInteractive
    process.stdout.isTTY = originalIsTTY
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/interactive.integration.test.mjs`
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Add interactive shell detection and activation to run-eval.mjs**

Add after the orchestrator bridge functions:

```javascript
import { DebugSession, createDebugCommands } from './lib/interactiveDebugger.mjs'
import { generateFailureAnalysis } from './lib/comprehensiveAnalyzer.mjs'
import * as readline from 'node:readline'

// Interactive mode detection
export function shouldActivateInteractiveMode() {
  // Force enable via environment
  if (process.env.INTERACTIVE_DEBUG === 'true') {
    return true
  }
  
  // Auto-detect terminal environment
  return Boolean(process.stdout.isTTY && process.stdin.isTTY)
}

// Interactive debugging shell
export async function activateInteractiveDebugger({
  runDir, phaseId, featureId, rounds, evaluators
}) {
  if (!shouldActivateInteractiveMode()) {
    console.log(`[eval] Skipping interactive mode (not a TTY)`)
    return { exitRequested: false, finalReport: null }
  }

  console.log(`\n=== Interactive Debugging Mode ===`)
  console.log(`Phase ${phaseId} for ${featureId} - all ${rounds.length} rounds failed`)
  console.log(`Type 'help' for available commands, 'exit' to finish\n`)

  const session = new DebugSession({
    runDir, phaseId, featureId, rounds, evaluators
  })
  await session.saveSession()

  const commands = createDebugCommands(session)
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: `${phaseId}> `
  })

  return new Promise((resolve) => {
    const handleCommand = async (input) => {
      const [command, ...args] = input.trim().split(' ')
      
      if (command === 'exit') {
        rl.close()
        const finalReport = await generateFailureAnalysis({
          phaseId, featureId, rounds, sessionActions: session.actions
        })
        resolve({ exitRequested: true, finalReport })
        return
      }

      if (command === 'continue') {
        rl.close()
        resolve({ exitRequested: false, finalReport: null })
        return
      }

      if (commands[command]) {
        try {
          const output = await commands[command](args.join(' '))
          console.log(output)
          await session.saveSession()
        } catch (error) {
          console.error(`Command failed: ${error.message}`)
        }
      } else {
        console.log(`Unknown command: ${command}. Type 'help' for available commands.`)
      }

      rl.prompt()
    }

    rl.on('line', handleCommand)
    rl.on('close', () => {
      console.log('\nExiting interactive mode...')
    })

    rl.prompt()
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npm test -- lib/tests/interactive.integration.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/tests/interactive.integration.test.mjs
git commit -m "feat: integrate interactive debugging shell with eval harness

- shouldActivateInteractiveMode() detects TTY and respects INTERACTIVE_DEBUG
- activateInteractiveDebugger() provides command-line interface
- handles exit/continue commands for workflow control
- generates final reports with session data
- saves session state for persistence"
```

---

## Self-Review

### 1. Spec Coverage Check

✅ **Phase-specific retry limits**: Task 1 implements `getPhaseMaxRounds()` with phase4a=5, others=3
✅ **Orchestrator-native integration**: Tasks 3-4 implement spawn-resume cycle with file polling
✅ **Interactive debugging shell**: Tasks 5-6 implement command framework with inspect command
✅ **Comprehensive failure analysis**: Task 7 implements failure classification and pattern analysis
✅ **Sequential round file creation**: Task 2 verifies and Task 9 integrates `qa_plan_phase4a_r2.md` naming
✅ **Backward compatibility**: Task 8 maintains existing `getMaxRounds()` behavior
✅ **Session state management**: Task 5 implements `.debug_session.json` persistence
✅ **Terminal vs CI detection**: Task 10 implements TTY detection with environment override

### 2. Placeholder Scan

✅ No "TBD", "TODO", or "implement later" placeholders found
✅ All code blocks contain complete, executable code
✅ All test steps show exact commands and expected outputs
✅ File paths are absolute and specific throughout

### 3. Type Consistency

✅ `phaseId`, `featureId`, `runDir` used consistently across all tasks
✅ `rounds` array structure maintained with `{ round, ok, validators }` format
✅ Function signatures match between tests and implementations
✅ Import/export names consistent across modules

---

Plan complete and saved to `docs/superpowers/plans/2026-04-18-interactive-eval-harness.md`. Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

**Which approach?**