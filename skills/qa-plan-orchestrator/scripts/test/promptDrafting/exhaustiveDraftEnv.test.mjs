import { describe, it, expect } from 'vitest'
import {
  resolveExhaustiveDraft,
  resolveDraftingMode,
  isExhaustiveMode,
  nextDraftingModeStamp,
  draftingModeContradictsEnv,
} from '../../lib/promptDrafting/exhaustiveDraftEnv.mjs'

describe('resolveExhaustiveDraft', () => {
  it("returns true only for exactly '1'", () => {
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: '1' })).toBe(true)
  })
  it('returns false for unset / empty / other values', () => {
    expect(resolveExhaustiveDraft({})).toBe(false)
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: '' })).toBe(false)
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: 'true' })).toBe(false)
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: '0' })).toBe(false)
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: ' 1 ' })).toBe(true) // trimmed
  })
  it('defaults env to process.env (no throw when called with no arg)', () => {
    expect(typeof resolveExhaustiveDraft()).toBe('boolean')
  })
})

// Item 003 fix round 1, finding 1: task.drafting_mode is stamped ONCE at phase-4a start and
// every mode-sensitive site reads the stamp, never live env. A task.json with no stamp
// (pre-003 runs) behaves as legacy — the safe backward-compatible default.
describe('resolveDraftingMode / isExhaustiveMode (read the stamp, never live env)', () => {
  it('reads an existing "exhaustive" stamp', () => {
    expect(resolveDraftingMode({ drafting_mode: 'exhaustive' })).toBe('exhaustive')
    expect(isExhaustiveMode({ drafting_mode: 'exhaustive' })).toBe(true)
  })
  it('reads an existing "legacy" stamp', () => {
    expect(resolveDraftingMode({ drafting_mode: 'legacy' })).toBe('legacy')
    expect(isExhaustiveMode({ drafting_mode: 'legacy' })).toBe(false)
  })
  it('defaults to legacy when no stamp is present (pre-003 task.json back-compat)', () => {
    expect(resolveDraftingMode({})).toBe('legacy')
    expect(resolveDraftingMode(undefined)).toBe('legacy')
    expect(isExhaustiveMode({})).toBe(false)
  })
  it('defaults to legacy for a garbage stamp value', () => {
    expect(resolveDraftingMode({ drafting_mode: 'bogus' })).toBe('legacy')
  })
})

describe('nextDraftingModeStamp (the value to persist this call)', () => {
  it('seeds "exhaustive" from env on first stamp', () => {
    expect(nextDraftingModeStamp({}, { FQPO_EXHAUSTIVE_DRAFT: '1' })).toBe('exhaustive')
  })
  it('seeds "legacy" from env on first stamp', () => {
    expect(nextDraftingModeStamp({}, {})).toBe('legacy')
  })
  it('an existing stamp wins unconditionally — env is never consulted again', () => {
    expect(nextDraftingModeStamp({ drafting_mode: 'legacy' }, { FQPO_EXHAUSTIVE_DRAFT: '1' })).toBe('legacy')
    expect(nextDraftingModeStamp({ drafting_mode: 'exhaustive' }, {})).toBe('exhaustive')
  })
})

describe('draftingModeContradictsEnv (the resume-time loud-warning trigger)', () => {
  it('no prior stamp -> never a contradiction', () => {
    expect(draftingModeContradictsEnv({}, { FQPO_EXHAUSTIVE_DRAFT: '1' })).toBe(false)
  })
  it('stamp "legacy" but env now says exhaustive -> contradiction', () => {
    expect(draftingModeContradictsEnv({ drafting_mode: 'legacy' }, { FQPO_EXHAUSTIVE_DRAFT: '1' })).toBe(true)
  })
  it('stamp "exhaustive" but env now says legacy -> contradiction', () => {
    expect(draftingModeContradictsEnv({ drafting_mode: 'exhaustive' }, {})).toBe(true)
  })
  it('stamp agrees with env -> no contradiction', () => {
    expect(draftingModeContradictsEnv({ drafting_mode: 'exhaustive' }, { FQPO_EXHAUSTIVE_DRAFT: '1' })).toBe(false)
    expect(draftingModeContradictsEnv({ drafting_mode: 'legacy' }, {})).toBe(false)
  })
})

// The full flag on -> off -> on resume cycle (finding 1's headline test): once stamped, the
// mode never flips again for this task, regardless of how the live env moves around it.
describe('flag on -> off -> on resume cycle keeps the stamp sticky', () => {
  it('stamps exhaustive once, then ignores every subsequent env flip', () => {
    let task = {}
    task.drafting_mode = nextDraftingModeStamp(task, { FQPO_EXHAUSTIVE_DRAFT: '1' })
    expect(task.drafting_mode).toBe('exhaustive')

    // env flips off — stamp must not move
    expect(draftingModeContradictsEnv(task, {})).toBe(true)
    task.drafting_mode = nextDraftingModeStamp(task, {})
    expect(task.drafting_mode).toBe('exhaustive')

    // env flips back on — still no contradiction, still sticky
    expect(draftingModeContradictsEnv(task, { FQPO_EXHAUSTIVE_DRAFT: '1' })).toBe(false)
    task.drafting_mode = nextDraftingModeStamp(task, { FQPO_EXHAUSTIVE_DRAFT: '1' })
    expect(task.drafting_mode).toBe('exhaustive')
  })
})
