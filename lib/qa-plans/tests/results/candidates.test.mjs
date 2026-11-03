import {expect,test} from 'vitest'
import {candidateTable,candidateClock} from '../../results/candidates.mjs'
const legacy='## Defect candidates\n| ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- |\n| DC-1 | [I-1](findings/issues/I-1.md) | High | real | owner | |\n\n'
test('candidate parser ignores unrelated invalid sections while legacy clocks remain explicitly unproven',()=>{
 const table=candidateTable({text:'Run: invalid\n## Summary\nmalformed\n'+legacy})
 expect(table.rows[0]).toMatchObject({id:'DC-1',verdict:'real'})
 expect(candidateClock(table.rows[0],table,'BCIN-1/a')).toMatchObject({proven:false,firstRecordedAt:null})
 expect(()=>candidateTable({text:legacy+legacy})).toThrow('CANDIDATE_TABLE_REQUIRED')
})
test('candidate layout metadata remains available for an accepted empty noncanonical table', () => {
 const table=candidateTable({text:'## Defect candidates\nFirst recorded at | ID | Finding | Severity | Verdict | Reason | Jira\n:---: | --- | --- | --- | --- | --- | ---\n\n'})
 expect(table.rows).toEqual([])
 expect(table.layout.header).toEqual(['First recorded at','ID','Finding','Severity','Verdict','Reason','Jira'])
 expect(table.layout.borders).toEqual({leadingBorder:false,trailingBorder:false})
})
