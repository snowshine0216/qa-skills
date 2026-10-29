import { existsSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fromRoot, read } from './qaSkillDocumentationSupport.mjs'

// The qa-plan-orchestrator / gap-miner / qa-browser-test guides were retired
// (ADR 0051). The lifecycle guide and the dated enhancements report are kept as
// history; their skill links resolve only at tag pre-qpo-qbt-retirement.
const markdownFiles = [
  'docs/adr/0051-retire-qpo-qbt-skills.md',
]
const htmlFiles = []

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
    const missing = missingTargets('docs/adr/0051-retire-qpo-qbt-skills.md', [
      '</etc/hosts>',
      '../../../outside.md',
    ])
    expect(missing).toHaveLength(2)
  })
})
