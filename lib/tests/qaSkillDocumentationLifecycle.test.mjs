import { expect, it } from 'vitest'
import { read } from './qaSkillDocumentationSupport.mjs'

it('provides the canonical lifecycle decisions and artifact boundaries', () => {
  const guide = read('docs', 'qa-plan-testing-lifecycle.md')
  for (const heading of [
    '# QA Planning to Browser Testing: Start Here',
    '## Mental Model',
    '## Which Skill Should I Run?',
    '## Happy Path',
    '## Artifact Boundaries',
    '## Resume, Repair, or Regenerate?',
    '## BCIN-8194 Worked Recovery Example',
    '## Common Failure States',
    '## Further Reading',
  ]) expect(guide).toContain(heading)
  for (const skill of ['qa-plan-orchestrator', 'qa-plan-gap-miner', 'qa-browser-test']) {
    expect(guide).toContain(skill)
  }
  expect(guide).toContain('five `Workstation-*` → `Webstation-*`/browser-SPA substitutions')
  expect(guide).toContain('not proof that scope was intentionally approved')
  expect(guide).toContain('Current approved snapshot: **617 checks** across **14 shard files**, with digest-bound approval and execution paused before Stages 5 and 6.')
  expect(guide).toContain('Historic pre-regeneration snapshot only: **147 checks** across **nine shard files**.')
  expect(guide).toContain('do not regenerate its source plan merely to fix browser instructions')
})
