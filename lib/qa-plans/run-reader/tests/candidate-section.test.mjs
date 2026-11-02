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
