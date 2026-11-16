import { expect, test } from 'vitest'
import { BLOCK_MARKER, runDirLabel, withResultsBlock } from '../../lib/pr/prBody.mjs'
import { parseResultsBlock } from '../../../../../lib/ai-qa/resultsBlock.mjs'

const blockOf = tcs => `\`\`\`ai-qa\n${JSON.stringify({ schema: 'ai-qa/v1', kind: 'ai-fix', tcsFixed: tcs, tcsNotFixed: [] })}\n\`\`\``
const PROSE = '## Description\n\nFixture prose.'

test('the block is appended after the prose, under a marker comment', () => {
  expect(withResultsBlock(`${PROSE}\n`, blockOf(['TC00001_01']))).toBe(`${PROSE}\n\n${BLOCK_MARKER}\n${blockOf(['TC00001_01'])}\n`)
})

test('re-finalizing replaces the earlier block and marker instead of adding a second one', () => {
  const once = withResultsBlock(PROSE, blockOf(['TC00001_01']))
  const twice = withResultsBlock(once, blockOf(['TC00002_02']))
  expect(twice).toBe(withResultsBlock(PROSE, blockOf(['TC00002_02'])))
  expect(parseResultsBlock(twice)).toMatchObject({ state: 'valid', tcsFixed: ['TC00002_02'] })
})

test('an ai-qa block quoted as an example inside a four-backtick fence is kept', () => {
  const quoted = `${PROSE}\n\n\`\`\`\`md\n${blockOf(['TC00009_09'])}\n\`\`\`\``
  const result = withResultsBlock(quoted, blockOf(['TC00001_01']))
  expect(result).toContain('TC00009_09')
  expect(parseResultsBlock(result)).toMatchObject({ state: 'valid', tcsFixed: ['TC00001_01'] })
})

test('a malformed ai-qa fence in the prose is left for the final parse to refuse', () => {
  const result = withResultsBlock(`${PROSE}\n\n~~~ai-qa\n{}\n~~~`, blockOf(['TC00001_01']))
  expect(parseResultsBlock(result)).toEqual({ state: 'invalid', reason: 'multiple-blocks' })
})

test('the run dir label is the repository-relative output path, or nothing outside it', () => {
  expect(runDirLabel('/repo/output/qa-wdio-fix-jobs/Fixture_Job-20261027')).toBe('output/qa-wdio-fix-jobs/Fixture_Job-20261027')
  expect(runDirLabel('/repo/output/qa-wdio-fix-jobs/Fixture_Job/')).toBe('output/qa-wdio-fix-jobs/Fixture_Job')
  expect(runDirLabel('/tmp/elsewhere/run')).toBeUndefined()
})
