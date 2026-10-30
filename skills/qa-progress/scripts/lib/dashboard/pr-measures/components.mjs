import { rateMeasure } from '../../metrics/rounding.mjs'
export function reportedTcRate(answers) {
  const k=answers.reduce((sum,answer)=>sum+BigInt(answer.tcsFixedCount),0n)
  const n=answers.reduce((sum,answer)=>sum+BigInt(answer.tcsFixedCount)+BigInt(answer.tcsNotFixedCount),0n)
  if(n<=BigInt(Number.MAX_SAFE_INTEGER))return rateMeasure(Number(k),Number(n))
  return {k:k.toString(),n:n.toString(),rate:null,interval:null,display:'Unavailable',
    reason:'COMPONENTS_EXCEED_SUPPORTED_INTERVAL_RANGE',
    qualification:'Exact reported counts exceed the supported interval range.',
    exactComponents:{k:k.toString(),n:n.toString()}}
}
