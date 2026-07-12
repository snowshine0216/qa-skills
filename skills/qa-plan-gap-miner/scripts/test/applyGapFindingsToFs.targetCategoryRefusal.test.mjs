// Regression test for a Task 1.3 review finding: the target_category guard in the
// applyGapFindingsToFs write loop `continue`s on tcError WITHOUT recording the
// refusal on the write entry, so summaryBuilder.mjs (which classifies emitted vs
// refused purely off w.refuseReason) falsely lists the blocked write as emitted
// and omits it from "Refused entries". This end-to-end test drives a real
// write_new entry with a non-canonical target_category through
// applyGapFindingsToFs with a real temp dir and asserts both halves of the
// contract: the article is not written to disk, AND summary.md classifies the
// entry as refused (not emitted).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyGapFindingsToFs } from '../lib/applyGapFindingsToFs.mjs'

describe('applyGapFindingsToFs — target_category refusal must be visible to summary.md (write_new)', () => {
  let warnSpy
  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    warnSpy.mockRestore()
  })

  it('a write_new entry with a non-canonical target_category is (a) not written to disk and (b) classified as refused, not emitted, in summary.md', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'gap-tc-refusal-'))
    mkdirSync(join(repoRoot, 'knowledge', 'cross_functional'), { recursive: true })

    const runDir = join(repoRoot, 'output', 'qa-plan-gap-miner', 'TEST-TC-1')
    mkdirSync(runDir, { recursive: true })
    const findingsPath = join(runDir, 'gap_findings.json')

    writeFileSync(
      findingsPath,
      JSON.stringify({
        feature_key: 'TEST-TC-1',
        gaps_found: [
          {
            verdict: 'new',
            pattern_id: 'xf_bad_category',
            defect_keys: ['D-1'],
            plan_section_extended: 'Test',
            generalizability_argument: 'test',
            if_new: {
              // target_category is not on CANONICAL_TARGET_CATEGORIES (see
              // xfArticleFrontmatter.mjs) — this is the LLM-invented value the
              // authoring-time guard exists to catch.
              frontmatter: {
                pattern_id: 'xf_bad_category',
                title: 'T',
                tier: 'universal',
                target_category: 'Sort Behavior',
              },
              body: '## Why\n\nbody\n',
            },
            if_reinforce_additive: null,
            if_reinforce_mutating: null,
          },
        ],
        non_gaps: [],
      }),
    )

    const articleAbs = join(repoRoot, 'knowledge', 'cross_functional', 'xf_bad_category.md')

    try {
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-TC-1', runDir },
        existing: { patternIds: [], statuses: {} },
        repoRoot,
      })

      // (a) the article file must NOT be written.
      expect(existsSync(articleAbs)).toBe(false)

      // (b) summary.md must classify the entry as refused, not emitted.
      const summary = readFileSync(join(runDir, 'summary.md'), 'utf8')

      const emittedSection = summary.split('## Emitted articles (new)')[1].split('## Reinforced articles')[0]
      expect(emittedSection).not.toMatch(/xf_bad_category/)

      const refusedSection = summary.split('## Refused entries')[1].split('## Skipped')[0]
      expect(refusedSection).toMatch(/xf_bad_category/)
      expect(refusedSection).toMatch(/target_category/)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
