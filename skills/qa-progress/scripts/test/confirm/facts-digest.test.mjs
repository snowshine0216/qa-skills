import { expect, test } from 'vitest'
import { factsDigestOf } from '../../lib/pr/suggest.mjs'

// T13-02 binds each confirmation to (number, factsDigest), reusing the T13-01 digest. NB3: the digest keeps
// its own normalisation (R4), because its input may no longer come only from the results-block parser.
const BLOCK = { state: 'valid', schema: 'ai-qa/v1', kind: 'ai-fix', tcsFixed: ['TC00002_02', 'TC00001_01'],
  tcsNotFixed: [{ id: 'TC00004_04', reason: 'product defect QAC-0002' }, { id: 'TC00003_03', reason: 'flaky grid' }] }
const FACTS = { title: 'QAC-569; stabilize export oracles', headRef: 'fix/export-oracles-20261009', loc: 269, resultsBlock: BLOCK }

test('T13-02 NB3 factsDigestOf sorts and de-duplicates TC lists and collapses title whitespace itself', () => {
  const digest = factsDigestOf(FACTS)
  expect(digest).toMatch(/^[0-9a-f]{64}$/)
  const duplicated = { ...BLOCK, tcsFixed: ['TC00001_01', 'TC00002_02', 'TC00001_01'],
    tcsNotFixed: [...BLOCK.tcsNotFixed].reverse().concat(BLOCK.tcsNotFixed[1]) }
  expect(factsDigestOf({ ...FACTS, resultsBlock: duplicated })).toBe(digest)
  expect(factsDigestOf({ ...FACTS, title: '  QAC-569;   stabilize export\toracles ' })).toBe(digest)
})

test('T13-02 a change an owner would confirm changes the digest', () => {
  const digest = factsDigestOf(FACTS)
  for (const changed of [{ loc: 270 }, { headRef: 'qa/export-oracles' }, { title: 'QAC-569; stabilize export oracle' },
    { resultsBlock: { ...BLOCK, tcsFixed: ['TC00001_01'] } }, { resultsBlock: { state: 'absent' } }]) {
    expect(factsDigestOf({ ...FACTS, ...changed }), JSON.stringify(changed)).not.toBe(digest)
  }
})
