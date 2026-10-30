import { it, expect } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { refinedFixture } from './fixtures/refined-normalized.mjs'
import { eventId, site } from './fixtures/provider.mjs'

const changeComment=(data,transform)=>({...data,observations:data.observations.map(observation=>({...observation,
  comments:{...observation.comments,entries:observation.comments.entries.map(transform)},
  issue:{...observation.issue,fields:{...observation.issue.fields,
    comment:{...observation.issue.fields.comment,comments:observation.issue.fields.comment.comments.map(transform)}}}}))})

const contradiction=(data,kind)=>{
  const changed=changeComment(data,comment=>({...comment,...(kind==='clock'?
    {created:'2026-10-27T11:00:00+0800'}:{body:kind==='note'?'ai-verify: pass — edited reason':'ai-verify: blocked env-down'})}))
  return kind==='body'||kind==='A-B-A' ? {...changed,observations:changed.observations.map(observation=>({...observation,
    issue:{...observation.issue,fields:{...observation.issue.fields,labels:['ai-verify-blocked']}}}))} : changed
}

it.each(['partial','none','wrong-path','wrong-owner','wrong-site','wrong-issue','wrong-comment','wrong-clock'])(
  'qualifies %s binding without substituting an unreferenced complete source',async kind=>{
    const f=await refinedFixture({partialId:'z-partial-original',reverse:true})
    try{
      let inputs=[f.complete],item={}
      if(kind==='partial') inputs=[f.partial]
      if(kind==='none') inputs=[]
      if(kind==='wrong-path') {writeFileSync(join(f.root,'unregistered-copy.json'),JSON.stringify(f.data));inputs=[{path:'unregistered-copy.json',sha256:f.complete.sha256}]}
      if(kind==='wrong-owner') item={id:eventId('unproved-owner')}
      if(kind==='wrong-site') item={metadata:{provider:'other.atlassian.net',issueId:'42'}}
      if(kind==='wrong-issue') item={metadata:{provider:site,issueId:'99'}}
      if(kind==='wrong-clock') item={eventTime:'2026-10-27T03:00:00Z'}
      if(kind==='wrong-comment') {
        const other=f.original('other-comment',data=>changeComment(data,comment=>({...comment,id:'e1',created:'2026-10-26T10:00:00+0800'})))
        await f.admit([other]);inputs=[other]
      }
      expect((await f.admit([f.normalized({inputs,item})])).accepted).toBe(1)
      expect(f.query().span.rtt.retainedCount).toBe(0)
    }finally{f.close()}
  })

it('rejects wrong hash before admission and does not attribute blocked to the rejected revision',async()=>{
  const f=await refinedFixture()
  try{
    const result=await f.admit([f.normalized({inputs:[{path:f.complete.path,sha256:'a'.repeat(64)}]})])
    expect(result).toMatchObject({accepted:0,rejected:[{code:'HASH_MISMATCH'}]})
    expect(f.query().span.rtt.components).toEqual({passed:1,failed:0,blocked:0})
    expect(f.record().rawValue).toBe('ai-verify-pass')
  }finally{f.close()}
})

it('resolves every normalized revision through its own envelope inputs',async()=>{
  const f=await refinedFixture()
  try{
    await f.admit([f.normalized({id:'first-bound'})])
    expect(f.query().span.rtt.components.blocked).toBe(1)
    await f.admit([f.normalized({id:'second-partial-bound',inputs:[f.partial],observedAt:'2026-10-31T00:00:00Z',item:{outcome:'ai-verify-failed'}})])
    expect(f.record().rawValue).toBe('ai-verify-failed')
    expect(f.query().span.rtt.retainedCount).toBe(0)
  }finally{f.close()}
})

it('combines equivalent complete bound copies once and retains both original envelope references',async()=>{
  const f=await refinedFixture()
  try{
    const duplicate=f.original('duplicate-complete');await f.admit([duplicate])
    await f.admit([f.normalized({inputs:[f.complete,duplicate]})])
    const result=f.query();expect(result.span.rtt.components.blocked).toBe(1)
    expect(result.rtt.selectedIssues).toHaveLength(1)
    for(const source of [f.complete,duplicate])expect(result.rtt.selectedIssues[0].proofRefs).toContainEqual(
      expect.objectContaining({sourceId:source.id,path:source.path,sha256:source.sha256}))
  }finally{f.close()}
})

it.each(['clock','body','note','A-B-A'])('retains contradictory %s originals even when a clean endpoint is bound',async kind=>{
  const f=await refinedFixture()
  try{
    const bad=f.original('unbound-contradiction',data=>contradiction(data,kind))
    await f.admit([bad])
    let endpoint=f.complete
    if(kind==='A-B-A'){endpoint=f.original('clean-endpoint',data=>({...data,observedAt:'2026-10-31T00:00:00Z',
      observations:data.observations.map(observation=>({...observation,observedAt:'2026-10-31T00:00:00Z'}))}));await f.admit([endpoint])}
    await f.admit([f.normalized({inputs:[endpoint],observedAt:'2026-11-01T00:00:00Z'})])
    const result=f.query();expect(result.span.rtt.retainedCount).toBe(0)
    if(kind!=='clock')expect(result.rtt.details.some(event=>event.gaps.some(gap=>gap.code==='verification-comment-edited'))).toBe(true)
  }finally{f.close()}
})

it('does not invent a material edit for equivalent plain and ADF complete originals',async()=>{
  const f=await refinedFixture()
  try{
    const adf=f.original('adf-complete',data=>changeComment(data,comment=>({...comment,body:{type:'doc',version:1,
      content:[{type:'paragraph',content:[{type:'text',text:'ai-verify: pass'}]}]}})))
    await f.admit([adf]);await f.admit([f.normalized({inputs:[adf]})])
    expect(f.query().span.rtt.components.blocked).toBe(1)
    expect(f.query().rtt.details.some(event=>event.gaps.some(gap=>gap.code==='verification-comment-edited'))).toBe(false)
  }finally{f.close()}
})

it.each([['clock',false],['clock',true],['body',false],['body',true]])(
  'does not choose a convenient subset of incompatible bound %s candidates reverse=%s',async(kind,reverse)=>{
    const f=await refinedFixture({reverse})
    try{
      const bad=f.original('contradictory-bound-complete',data=>contradiction(data,kind))
      await f.admit([bad])
      await f.admit([f.normalized({inputs:reverse?[bad,f.complete]:[f.complete,bad]})])
      expect(f.query().span.rtt.retainedCount).toBe(0)
      expect(f.query().rtt.details.some(event=>event.gaps.length>0)).toBe(true)
    }finally{f.close()}
  })
