import {expect,test} from 'vitest'
import {readCandidateSection} from '../candidate-section.mjs'
import {candidateLineage} from '../candidate-lineage.mjs'
test('finding association and explicit original candidate mapping stay distinct from run lineage',()=>{
 const text='## Defect candidates\n| ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- |\n| DC-1 | [I-1](findings/issues/I-1.md) | High | needs-info | | |\n\n'
 const [row]=readCandidateSection({text,run:'BCIN-1/a',findingText:()=>null})
 expect(row).toMatchObject({code:'CANDIDATE_FINDING_UNBOUND',value:{verdict:'needs-info'},firstRecordedAt:null})
 expect(candidateLineage(JSON.stringify({lineage:{relation:'reclassification',originalRun:'a'}}),'DC-1').originalCandidate).toBeNull()
 expect(candidateLineage(JSON.stringify({candidateOrigins:{'DC-1':{run:'../escape',id:'DC-1'}}}),'DC-1').code).toBe('CANDIDATE_ORIGIN_INVALID')
})
test('independent section reader retains a bound clock and human value with clock before ID', () => {
 const finding='[I-1](findings/issues/I-1.md)',at='2026-10-27T00:00:00+00:00'
 const binding={run:'BCIN-1/a',rows:{'DC-1':{finding,firstRecordedAt:at}}}
 const text=`Run: invalid\n## Summary\nbroken\n## Defect candidates\n| First recorded at | ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- | --- |\n| ${at} | DC-1 | ${finding} | **P1** | **real** | owner | BCIN-9 |\n\n<!-- qa-candidates/v1 ${JSON.stringify(binding)} -->\n`
 const [row]=readCandidateSection({text,run:'BCIN-1/a',findingText:()=> '# I-1: synthetic\n- Kind: product (confirmed)\n- Seen: 3 of 3\n'})
 expect(row).toMatchObject({id:'DC-1',firstRecordedAt:at,value:{verdict:'real',reason:'owner'}})
})
