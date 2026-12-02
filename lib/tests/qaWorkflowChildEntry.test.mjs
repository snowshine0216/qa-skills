import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolvePlannerArtifact } from '../../skills/qa-summary/scripts/lib/planner-artifacts/resolvePlannerArtifact.mjs'
import { runPhase0 } from '../../skills/qa-summary/scripts/lib/run-lifecycle/phase0.mjs'

const REPO_ROOT = resolve(import.meta.dirname, '..', '..')
const ENTRY_HEADING = '## QA workflow entry'

const ENTRIES = Object.freeze({
  'qa-test-plan': [
    /direct, unambiguous user request/i,
    /feature key/i,
    /owner opens the detailed stage/i,
    /separately approves the completed plan/i,
  ],
  'qa-test-run': [
    /direct, unambiguous user request/i,
    /approved plan/i,
    /saved run/i,
  ],
  'qa-test-explore': [
    /direct, unambiguous user request/i,
    /--dry-run/,
    /report editor/i,
    /environment and account checks/i,
  ],
  'qa-summary': [
    /direct, unambiguous user request/i,
    /PLANNER_PLAN_PATH/,
    /output\/qa-test-plan\/<KEY>\/test-plan\.md/,
    /approval.*publish/is,
  ],
  'customer-defect-analysis': [
    /direct, unambiguous user request/i,
    /one customer Jira issue/i,
    /human approves/i,
  ],
  'harness-scorecard': [
    /direct, unambiguous user request/i,
    /loopback.*serve/is,
    /show.*status/is,
    /refresh.*collect/is,
    /does not authorize.*--public/is,
  ],
  'qa-wdio-author': [
    /direct, unambiguous user request/i,
    /verbatim request/i,
    /automation contract/i,
    /approval before authoring/i,
  ],
})

function skillMarkdown(name) {
  return readFileSync(resolve(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8')
}

function entrySection(markdown) {
  const start = markdown.indexOf(ENTRY_HEADING)
  if (start < 0) return ''
  const remaining = markdown.slice(start + ENTRY_HEADING.length)
  const nextHeading = remaining.search(/\n## /)
  return nextHeading < 0 ? remaining : remaining.slice(0, nextHeading)
}

describe('QA workflow child entries', () => {
  it.each(Object.entries(ENTRIES))('%s opts in with its existing gates', (name, patterns) => {
    const markdown = skillMarkdown(name)
    const section = entrySection(markdown)

    expect(section, `${name} must define ${ENTRY_HEADING}`).not.toBe('')
    for (const pattern of patterns) {
      expect(section, `${name} entry must match ${pattern}`).toMatch(pattern)
    }
  })

  it.each(Object.keys(ENTRIES))('%s remains explicit-only', (name) => {
    expect(skillMarkdown(name)).toMatch(/^disable-model-invocation: true$/m)
  })

  it('qa-summary consumes the canonical QA plan through its existing override', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-workflow-summary-'))
    const featureKey = 'FEAT-ROUTER'
    const runDir = join(root, 'output', 'qa-summary', featureKey)
    const planPath = join(root, 'output', 'qa-test-plan', featureKey, 'test-plan.md')

    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await mkdir(join(runDir, 'archive'), { recursive: true })
    await mkdir(dirname(planPath), { recursive: true })
    await writeFile(planPath, '# Canonical QA plan\n\nStatus: approved\n', 'utf8')

    try {
      const phase0Code = await runPhase0(featureKey, runDir, {
        planner_plan_path: planPath,
        confluence_page_url: 'https://wiki.example.test/pages/router',
      })
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
      const resolved = await resolvePlannerArtifact({
        featureKey,
        plannerRunRoot: task.planner_run_root,
        plannerPlanPath: task.planner_plan_path,
        runDir,
      })

      expect(phase0Code).toBe(0)
      expect(task.planner_plan_path).toBe(planPath)
      expect(resolved.planPath).toBe(planPath)
      expect(resolved.seedMarkdown).toContain('# Canonical QA plan')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
