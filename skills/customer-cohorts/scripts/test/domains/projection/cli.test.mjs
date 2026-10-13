import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { fixture, supplied } from '../../../../../../lib/q4-workflow/tests/customer-cohorts/fixtures/supplied.mjs'

const entry = fileURLToPath(new URL('../../../run.mjs', import.meta.url))
const run = (root, args) => spawnSync(process.execPath, [entry, ...args], {
  cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

test('outside-cwd import, fresh-process read and self-test preserve typed saved/pending results', () => {
  const f = fixture()
  try {
    const input = join(f.root, 'input.json'); writeFileSync(input, JSON.stringify(supplied()))
    const saved = run(f.root, ['import', '--input', input, '--fixture-root', f.root])
    expect(saved.status).toBe(0)
    expect(JSON.parse(saved.stdout)).toMatchObject({ status: 'imported', save: { verified: true } })
    const read = run(f.root, ['read', '--id', 'cohort-frozen', '--fixture-root', f.root])
    expect(read.status).toBe(0)
    expect(JSON.parse(read.stdout)).toMatchObject({ review: { state: 'pending' }, projection: { quarters: { Q3: { median: 62 } } } })
    const selfTest = run(f.root, ['self-test'])
    expect(selfTest.status).toBe(0)
    expect(JSON.parse(selfTest.stdout)).toMatchObject({ status: 'self-test-passed', actualCustomerReadiness: false })
  } finally { f.cleanup() }
}, 90000)

test('invalid usage/input, unavailable input and denied fixture persistence are typed 1/2/3', () => {
  const f = fixture()
  try {
    const input = join(f.root, 'input.json'); writeFileSync(input, JSON.stringify(supplied()))
    const invalid = run(f.root, ['refresh']); expect(invalid.status).toBe(1)
    expect(JSON.parse(invalid.stdout).error).toBe('INVALID_CONTRACT')
    const unavailable = run(f.root, ['import', '--input', join(f.root, 'absent.json'), '--fixture-root', f.root])
    expect(unavailable.status).toBe(2)
    const blocker = join(f.root, 'regular-file'); writeFileSync(blocker, 'Synthetic invalid store root')
    const failure = run(f.root, ['import', '--input', input, '--fixture-root', blocker])
    expect(failure.status).toBe(3)
    expect(JSON.parse(failure.stdout).save.verified).toBe(false)
  } finally { f.cleanup() }
}, 90000)

test('linked skill frontmatter exposes its explicit command and source/comparison contract', () => {
  const skill = readFileSync(new URL('../../../../SKILL.md', import.meta.url), 'utf8')
  expect(skill).toMatch(/^---\nname: customer-cohorts\ndisable-model-invocation: true\n/)
  expect(skill).toContain('command: node skills/customer-cohorts/scripts/run.mjs')
  expect(skill).toContain('references/projection/source-contract.md')
})
