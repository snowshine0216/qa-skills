import { expect, it } from 'vitest'
import { assertEvidence } from './liveEvidence.mjs'

it('accepts flat source-ancestry evidence emitted by containment', () => {
  expect(() => assertEvidence(
    { containment: { kind: 'source-ancestry' } },
    { number: 42, evidence: { kind: 'source-ancestry', repository: 'mstr-kiai/server', ancestor: 'abc', descendant: 'def', contains: true } },
  )).not.toThrow()
})
