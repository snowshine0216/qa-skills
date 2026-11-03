import { expect,test } from 'vitest'
import { mkdtempSync,mkdirSync,writeFileSync,readFileSync,realpathSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { candidateTable,candidateClock } from '../../../../../lib/qa-plans/results/candidates.mjs'
const rootPath=fileURLToPath(new URL('../../../../../',import.meta.url))
test('callable producer operation inserts a native clock and rejects caller clock authority',{timeout:2*NODE_TIMEOUT_MS+5000},()=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'candidate-cli-'))),runDir=join(root,'BCIN-1/runs/a'),input=join(root,'input.json')
  try {
    mkdirSync(join(runDir,'findings/issues'),{recursive:true})
    writeFileSync(join(runDir,'test-results.md'),'## Defect candidates\n| ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- |\n\n')
    writeFileSync(join(runDir,'findings/issues/I-1.md'),'# I-1: synthetic\n- Kind: product (confirmed)\n- Seen: 3 of 3\n')
    const data={root,runDir,id:'DC-1',finding:'[I-1](findings/issues/I-1.md)'};writeFileSync(input,JSON.stringify(data))
    const invoke=()=>spawnSync(process.execPath,['skills/qa-test-run/scripts/candidates.mjs','--input',input],{cwd:rootPath,encoding:'utf8',timeout:NODE_TIMEOUT_MS})
    const added=invoke();expect(added.status,added.stderr).toBe(0)
    const text=readFileSync(join(runDir,'test-results.md'),'utf8'),table=candidateTable({text})
    expect(candidateClock(table.rows[0],table,'BCIN-1/a').proven).toBe(true)
    writeFileSync(input,JSON.stringify({...data,now:'2000-01-01T00:00:00Z'}))
    expect(invoke().status).toBe(1)
    expect(readFileSync(join(runDir,'test-results.md'),'utf8')).toBe(text)
  } finally {rmSync(root,{recursive:true,force:true})}
})
