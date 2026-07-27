// S10, surfaced while verifying finding #3 end-to-end on the real BCIN-8194
// plan: the wiki hook now fires on both finalization paths and still collected
// nothing, because the collector is looking one directory level too high.
//
// S0 moved qa-plan-orchestrator artifacts to
//   output/<source>/<key>/runs/<run-id>/{*.md, context/*.md}
// but collect() still derives output/<source>/<key>/ and scans only that level
// plus its context/. Post-S0 that directory holds `latest` and `runs` and
// nothing else, so every qa-plan-orchestrator feature collects zero files —
// phase7 as much as --refine. The hook is inert without this.
//
// Fix: an OPT-IN sourceRunDir override. The derived path stays the default so
// cmd-collect.mjs and qa-browser-test are untouched.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collect } from '../../lib/ingest/rawCollector.mjs'

const SOURCE = 'qa-plan-orchestrator'
const KEY = 'BCIN-8194'

function makeTree() {
  const base = mkdtempSync(join(tmpdir(), 'raw-collect-scoped-'))
  const outputDir = join(base, 'output')
  const rawDir = join(base, 'knowledge', 'raw')
  // The post-S0 layout: artifacts live under runs/<run-id>/, never at the feature root.
  const runDir = join(outputDir, SOURCE, KEY, 'runs', '20260724T084616Z-bd9fc994')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'qa_plan_final.md'), '# final plan\n')
  writeFileSync(join(runDir, 'context', `jira_issue_${KEY}.md`), '# jira\n')
  return { base, outputDir, rawDir, runDir }
}

describe('collect — run-scoped source directory', () => {
  it('collects nothing from the feature root under the post-S0 layout (the regression)', async () => {
    const { base, outputDir, rawDir } = makeTree()
    try {
      const result = await collect(outputDir, SOURCE, KEY, rawDir)
      expect(result.collected).toEqual([])
      expect(existsSync(join(rawDir, SOURCE, KEY))).toBe(false)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('collects the run dir when given an explicit sourceRunDir', async () => {
    const { base, outputDir, rawDir, runDir } = makeTree()
    try {
      const result = await collect(outputDir, SOURCE, KEY, rawDir, { sourceRunDir: runDir })

      // collected holds absolute destination paths
      expect(result.collected.sort()).toEqual([
        join(rawDir, SOURCE, KEY, 'context', `jira_issue_${KEY}.md`),
        join(rawDir, SOURCE, KEY, 'qa_plan_final.md'),
      ].sort())
      expect(existsSync(join(rawDir, SOURCE, KEY))).toBe(true)
      expect(readFileSync(join(rawDir, SOURCE, KEY, 'qa_plan_final.md'), 'utf8')).toBe('# final plan\n')
      expect(readFileSync(join(rawDir, SOURCE, KEY, 'context', `jira_issue_${KEY}.md`), 'utf8')).toBe('# jira\n')
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('still warns rather than throwing when the override points nowhere', async () => {
    const { base, outputDir, rawDir } = makeTree()
    try {
      const result = await collect(outputDir, SOURCE, KEY, rawDir, { sourceRunDir: join(base, 'nope') })
      expect(result.collected).toEqual([])
      expect(result.warnings.join(' ')).toMatch(/directory not found/)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('keeps the derived path as the default — the legacy flat layout is unchanged', async () => {
    const base = mkdtempSync(join(tmpdir(), 'raw-collect-legacy-'))
    try {
      const outputDir = join(base, 'output')
      const rawDir = join(base, 'knowledge', 'raw')
      const flat = join(outputDir, 'qa-browser-test', KEY)
      mkdirSync(flat, { recursive: true })
      writeFileSync(join(flat, 'final_report.md'), '# report\n')

      const result = await collect(outputDir, 'qa-browser-test', KEY, rawDir)

      expect(result.collected).toEqual([join(rawDir, 'qa-browser-test', KEY, 'final_report.md')])
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})
