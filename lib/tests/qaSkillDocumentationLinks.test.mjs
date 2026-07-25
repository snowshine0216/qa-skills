import { existsSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fromRoot, read } from './qaSkillDocumentationSupport.mjs'

const markdownFiles = [
  'docs/qa-plan-testing-lifecycle.md',
  'skills/qa-plan-orchestrator/SKILL.md',
  'skills/qa-plan-orchestrator/docs/BENCHMARKS.md',
  'skills/qa-plan-gap-miner/SKILL.md',
  'skills/qa-browser-test/SKILL.md',
]
const htmlFiles = [
  'docs/recent-qa-skill-enhancements.html',
  'skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html',
  'skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html',
  'skills/qa-plan-orchestrator/docs/benchmark-map.html',
  'skills/qa-plan-gap-miner/docs/workflow-diagram.html',
  'skills/qa-plan-gap-miner/docs/learning-loop.html',
  'skills/qa-browser-test/docs/workflow-diagram.html',
  'skills/qa-browser-test/docs/execution-and-recovery.html',
]

const isLocal = (target) => (
  target &&
  !target.startsWith('#') &&
  !/^(?:https?:|mailto:|javascript:)/i.test(target)
)
const normalizedTarget = (target) => decodeURIComponent(
  target.split('#')[0].replace(/^<|>$/g, ''),
)
const markdownTargets = (text) => (
  [...text.matchAll(/\[[^\]]*]\(([^)]+)\)/g)].map((match) => match[1])
)
const htmlTargets = (text) => (
  [...text.matchAll(/\bhref=["']([^"']+)["']/gi)].map((match) => match[1])
)
const isWithinRepository = (target) => {
  const pathFromRoot = relative(fromRoot(), target)
  return pathFromRoot === '' || (
    pathFromRoot !== '..' &&
    !pathFromRoot.startsWith(`..${sep}`) &&
    !isAbsolute(pathFromRoot)
  )
}
const missingTargets = (file, targets) => targets
  .filter(isLocal)
  .map(normalizedTarget)
  .map((target) => resolve(dirname(fromRoot(file)), target))
  .filter((target) => !isWithinRepository(target) || !existsSync(target))

describe('QA skill documentation links', () => {
  it('links every skill to the canonical and skill-specific guides', () => {
    const expected = {
      'skills/qa-plan-orchestrator/SKILL.md': [
        '../../docs/qa-plan-testing-lifecycle.md',
        'docs/qa-plan-orchestrator-workflow.html',
        'docs/coverage-to-final-plan.html',
        'docs/BENCHMARKS.md',
        'docs/benchmark-map.html',
      ],
      'skills/qa-plan-gap-miner/SKILL.md': [
        '../../docs/qa-plan-testing-lifecycle.md',
        'docs/workflow-diagram.html',
        'docs/learning-loop.html',
      ],
      'skills/qa-browser-test/SKILL.md': [
        '../../docs/qa-plan-testing-lifecycle.md',
        'docs/workflow-diagram.html',
        'docs/execution-and-recovery.html',
      ],
    }
    for (const [file, targets] of Object.entries(expected)) {
      const text = read(...file.split('/'))
      for (const target of targets) expect(text).toContain(`](${target})`)
    }
  })

  it('resolves every local Markdown and HTML target', () => {
    const missing = [
      ...markdownFiles.flatMap((file) => (
        missingTargets(file, markdownTargets(read(...file.split('/'))))
      )),
      ...htmlFiles.flatMap((file) => (
        missingTargets(file, htmlTargets(read(...file.split('/'))))
      )),
    ]
    expect(missing).toEqual([])
  })

  it('rejects absolute and repository-escaping local targets', () => {
    const missing = missingTargets('skills/qa-browser-test/SKILL.md', [
      '</etc/hosts>',
      '../../../outside.md',
    ])
    expect(missing).toHaveLength(2)
  })
})
