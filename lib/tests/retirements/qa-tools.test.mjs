import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const repoPath = (path) => new URL(path, new URL('../../../', import.meta.url))
const readJson = (path) => JSON.parse(readFileSync(repoPath(path), 'utf8'))

it.each(['qa-plan-portal', 'run-dashboard'])('removes the %s tool directory', (tool) => {
  expect(existsSync(repoPath(`tools/${tool}`))).toBe(false)
})

it('keeps the harness scorecard as the configured preview server', () => {
  const { configurations } = readJson('.claude/launch.json')
  const names = configurations.map(({ name }) => name)
  expect(names).toContain('harness-scorecard')
  expect(names).not.toContain('run-dashboard')
})

it('removes the npm command for the retired dashboard PNG viewer', () => {
  expect(readJson('package.json').scripts).not.toHaveProperty('test:browser:bcin-8194')
})
