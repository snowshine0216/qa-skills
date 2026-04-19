import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { writeFile, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DebugSession, createDebugCommands } from '../interactiveDebugger.mjs'

describe('interactiveDebugger - foundation', () => {
  let tempDir, session

  beforeEach(() => {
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

describe('interactiveDebugger - inspect command', () => {
  let tempDir, session

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'debug-test-'))
    session = new DebugSession({
      runDir: tempDir,
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      rounds: []
    })
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should provide detailed inspect output with round failures', async () => {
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
})
