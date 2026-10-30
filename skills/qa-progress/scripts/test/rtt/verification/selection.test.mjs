import { it, expect } from 'vitest'
import { effectiveEvent } from '../../../lib/rtt/verification/selection.mjs'

const raw = { recordId:'owner', identity:null, outcome:'pass', code:'not-reproducible', note:'Raw note', gaps:[] }
it.each([
  ['absent',{},'pass','not-reproducible'],
  ['undefined',{code:undefined},'pass','not-reproducible'],
  ['null',{code:null},'pass',null],
  ['string',{code:'not-reproducible'},'pass','not-reproducible'],
  ['wrong-family',{code:'env-down'},'pass','env-down'],
  ['changed absent',{},'blocked',null],
  ['changed undefined',{code:undefined},'blocked',null],
  ['changed null',{code:null},'blocked',null],
])('effective reason %s preserves explicit intent and legacy fallback',(_,override,outcome,code)=>{
  const input={...raw,effective:{ownerRecordId:'owner',outcome,...override}}
  const before=structuredClone(input), selected=effectiveEvent(input)
  expect(selected).toMatchObject({outcome,code,rawOutcome:'pass',rawCode:'not-reproducible',rawNote:'Raw note'})
  expect(input).toEqual(before)
})

it('explicit null cannot bypass the correction owner guard',()=>{
  const result=effectiveEvent({...raw,effective:{ownerRecordId:'foreign',outcome:'blocked',code:null}})
  expect(result.outcome).toBe('pass')
  expect(result.gaps.map(gap=>gap.code)).toContain('correction-owner-unproven')
})
