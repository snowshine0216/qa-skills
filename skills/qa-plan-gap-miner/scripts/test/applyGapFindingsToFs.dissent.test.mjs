// Dissent aggregation should not silently swallow fs errors. Bad inputs from
// one feature must not poison the aggregation for other features, but the
// operator should see a warning so a misconfiguration doesn't hide indefinitely.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectDissentAggregate } from '../lib/applyGapFindingsToFs.mjs'

describe('collectDissentAggregate', () => {
  let warnSpy
  beforeEach(() => { warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {}) })
  afterEach(() => { warnSpy.mockRestore() })

  it('returns [] when qa-plan-orchestrator output dir is absent', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dissent-'))
    try {
      expect(collectDissentAggregate(dir)).toEqual([])
      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('aggregates feedback lines from every feature subdir', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dissent-'))
    try {
      const featA = join(dir, 'output', 'qa-plan-orchestrator', 'FEAT-A')
      const featB = join(dir, 'output', 'qa-plan-orchestrator', 'FEAT-B')
      mkdirSync(featA, { recursive: true })
      mkdirSync(featB, { recursive: true })
      writeFileSync(join(featA, 'xf_audit_feedback.jsonl'), '{"pattern_id":"xf_a"}\n{"pattern_id":"xf_b"}\n')
      writeFileSync(join(featB, 'xf_audit_feedback.jsonl'), '{"pattern_id":"xf_c"}\n')

      const out = collectDissentAggregate(dir)
      expect(out).toHaveLength(3)
      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('logs a warning when one feedback file is unreadable but still aggregates the rest', () => {
    if (process.platform === 'win32') return  // chmod semantics differ on Windows
    if (process.getuid && process.getuid() === 0) return  // root bypasses 0o000

    const dir = mkdtempSync(join(tmpdir(), 'dissent-'))
    try {
      const featA = join(dir, 'output', 'qa-plan-orchestrator', 'FEAT-A')
      const featB = join(dir, 'output', 'qa-plan-orchestrator', 'FEAT-B')
      mkdirSync(featA, { recursive: true })
      mkdirSync(featB, { recursive: true })
      const goodFile = join(featA, 'xf_audit_feedback.jsonl')
      const badFile = join(featB, 'xf_audit_feedback.jsonl')
      writeFileSync(goodFile, '{"pattern_id":"xf_good"}\n')
      writeFileSync(badFile, '{"pattern_id":"xf_x"}\n')
      chmodSync(badFile, 0o000)  // simulate EACCES

      try {
        const out = collectDissentAggregate(dir)
        expect(out).toEqual(['{"pattern_id":"xf_good"}'])
        expect(warnSpy).toHaveBeenCalledTimes(1)
        const [msg] = warnSpy.mock.calls[0]
        expect(msg).toContain(badFile)
      } finally {
        chmodSync(badFile, 0o600)  // restore for cleanup
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
