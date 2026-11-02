import {expect,test} from 'vitest'
import {candidateTable,candidateClock} from '../../results/candidates.mjs'
const legacy='## Defect candidates\n| ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- |\n| DC-1 | [I-1](findings/issues/I-1.md) | High | real | owner | |\n\n'
test('candidate parser ignores unrelated invalid sections while legacy clocks remain explicitly unproven',()=>{
 const table=candidateTable({text:'Run: invalid\n## Summary\nmalformed\n'+legacy})
 expect(table.rows[0]).toMatchObject({id:'DC-1',verdict:'real'})
 expect(candidateClock(table.rows[0],table,'BCIN-1/a')).toMatchObject({proven:false,firstRecordedAt:null})
 expect(()=>candidateTable({text:legacy+legacy})).toThrow('CANDIDATE_TABLE_REQUIRED')
})
