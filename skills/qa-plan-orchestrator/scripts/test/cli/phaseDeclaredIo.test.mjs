// S3: the per-branch io DECLARATION that turns "the artifact is missing" from a
// thing a reader has to notice into a row the S6 completeness gate can raise.
//
// Every path here is GROUNDED in the resolver the pipeline itself uses, never
// re-derived by hand. A guessed path is worse than no declaration: it
// manufactures a permanent declared-but-missing violation for a file nothing
// was ever going to write. That is exactly the trap resolvePhaseSpawnOutputFiles
// documents for phase4c's zero-groups branch.
import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { declaredPhaseIo, SPAWN_OUTPUT_PHASES } from '../../lib/cli/phaseDeclaredIo.mjs'
import { resolvePhaseSpawnOutputFiles } from '../../lib/promptDrafting/phasePaths.mjs'

const RUN_DIR = '/tmp/fqpo-declared-io-run'
const FEATURE = 'BCIN-1234'
const outs = (io) => io.filter((entry) => entry.direction === 'out').map((entry) => entry.path)
const ins = (io) => io.filter((entry) => entry.direction === 'in').map((entry) => entry.path)

describe('declaredPhaseIo — outputs come from the pipeline\'s own resolver', () => {
  it.each([...SPAWN_OUTPUT_PHASES])(
    '%s declares exactly resolvePhaseSpawnOutputFiles, not a hand-written path',
    (phaseId) => {
      const task = { requested_source_families: ['jira'], phase4a_shards: [], compress_groups: [] }
      expect(outs(declaredPhaseIo(phaseId, FEATURE, RUN_DIR, task)))
        .toEqual(resolvePhaseSpawnOutputFiles(phaseId, FEATURE, RUN_DIR, task))
    },
  )

  it('tracks the phase4a shard fan-out rather than the single-file fallback', () => {
    const task = { phase4a_shards: ['grid', 'export'], phase4a_round: 1 }
    expect(outs(declaredPhaseIo('phase4a', FEATURE, RUN_DIR, task))).toEqual([
      join(RUN_DIR, 'drafts', 'qa_plan_phase4a_shard_grid_r2.md'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase4a_shard_export_r2.md'),
    ])
  })
})

describe('declaredPhaseIo — the non-spawn branches, each grounded in its write site', () => {
  it('phase2 declares the artifact lookup it logs as PHASE_2_COMPLETE', () => {
    expect(outs(declaredPhaseIo('phase2', FEATURE, RUN_DIR, {})))
      .toEqual([join(RUN_DIR, 'context', `artifact_lookup_${FEATURE}.md`)])
  })

  it('phase2_5 declares coverage_spine.json', () => {
    expect(outs(declaredPhaseIo('phase2_5', FEATURE, RUN_DIR, {})))
      .toEqual([join(RUN_DIR, 'coverage_spine.json')])
  })

  it('phase7 declares qa_plan_final.md', () => {
    expect(outs(declaredPhaseIo('phase7', FEATURE, RUN_DIR, {})))
      .toEqual([join(RUN_DIR, 'qa_plan_final.md')])
  })

  it('phase0 declares the state files it creates', () => {
    expect(outs(declaredPhaseIo('phase0', FEATURE, RUN_DIR, {})))
      .toEqual([join(RUN_DIR, 'task.json'), join(RUN_DIR, 'run.json')])
  })

  // phase0_5 authenticates a Figma session and phase4_5 delegates to the xf
  // audit gate; neither writes a run-dir artifact of its own. An empty
  // declaration is the honest answer — a phase with no io rows is not a
  // violation, a phase with a WRONG io row is.
  it.each(['phase0_5', 'phase4_5'])('%s declares no output rather than a guessed one', (phaseId) => {
    expect(outs(declaredPhaseIo(phaseId, FEATURE, RUN_DIR, {}))).toEqual([])
  })

  it('an unknown phase declares nothing at all', () => {
    expect(declaredPhaseIo('phase99', FEATURE, RUN_DIR, {})).toEqual([])
  })
})

describe('declaredPhaseIo — inputs are the phase\'s real prerequisite contract', () => {
  it('phase5b declares the four context files assertPhasePrerequisites enforces', () => {
    const task = { latest_draft_path: join(RUN_DIR, 'drafts', 'qa_plan_phase5a_r1.md') }
    expect(ins(declaredPhaseIo('phase5b', FEATURE, RUN_DIR, task))).toEqual([
      join(RUN_DIR, 'context', `artifact_lookup_${FEATURE}.md`),
      join(RUN_DIR, 'context', `review_notes_${FEATURE}.md`),
      join(RUN_DIR, 'context', `review_delta_${FEATURE}.md`),
      join(RUN_DIR, 'drafts', 'qa_plan_phase5a_r1.md'),
    ])
  })

  it('phase0 has no prerequisites — it is the phase that creates them', () => {
    expect(ins(declaredPhaseIo('phase0', FEATURE, RUN_DIR, {}))).toEqual([])
  })
})

describe('declaredPhaseIo — purity', () => {
  it('is a pure function of its arguments: same input, byte-identical output twice', () => {
    const task = { phase4a_shards: ['a'], phase4a_round: 0 }
    expect(JSON.stringify(declaredPhaseIo('phase4a', FEATURE, RUN_DIR, task)))
      .toBe(JSON.stringify(declaredPhaseIo('phase4a', FEATURE, RUN_DIR, task)))
  })

  it('does not mutate the task it is given', () => {
    const task = { phase4a_shards: ['a'], phase4a_round: 0 }
    const before = JSON.stringify(task)
    declaredPhaseIo('phase4a', FEATURE, RUN_DIR, task)
    expect(JSON.stringify(task)).toBe(before)
  })

  it('survives a missing task without throwing', () => {
    expect(() => declaredPhaseIo('phase4a', FEATURE, RUN_DIR, undefined)).not.toThrow()
  })
})
