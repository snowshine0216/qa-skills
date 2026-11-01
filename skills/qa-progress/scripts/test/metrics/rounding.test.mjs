import { it, expect } from 'vitest'
import { halfEven, rateMeasure } from '../../lib/metrics/rounding.mjs'
it('uses half-even decimal ties and six-decimal JSON from unrounded calculations', () => {
  expect(halfEven(1.25,1)).toBe('1.2')
  expect(halfEven(1.35,1)).toBe('1.4')
  expect(halfEven(2.675,2)).toBe('2.68')
  expect(halfEven(1.005,2)).toBe('1.00')
  expect(rateMeasure(4,6)).toMatchObject({ k:4,n:6,rate:0.666667,display:'66.7%',interval: { lower:0.299993,upper:0.903229 } })
  expect(rateMeasure(0,0)).toMatchObject({ rate:null, interval:null,display:'Unavailable' })
})
it('rounds exact integer-ratio percentage ties without binary multiplication moving the tie',()=>{
 expect(rateMeasure(11,2000).display).toBe('0.6%')
 expect(rateMeasure(29,2000).display).toBe('1.4%')
 expect(rateMeasure(117,2000).display).toBe('5.8%')
})
