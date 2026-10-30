import { it,expect } from 'vitest'
import { selectRetainedSource } from '../../../lib/dashboard/record-selection.mjs'
it('keeps arbitrary generic snapshot metadata untrusted without breaking source selection',()=>{
 const item={id:'pr:generic',key:'generic',stream:'script-fix',kind:'pull-request',eventTime:'2026-10-30T00:00:00Z',observedAt:'2026-10-30T04:00:00Z',pr:{facts:{detail:{state:'ok'}},confirmation:{state:'confirmed'}}}
 const rows=[1,2].map(revision=>({source_revision:revision,source_id:`generic-${revision}`,source_path:`generic-${revision}.json`,source_sha256:'a'.repeat(64),item_json:JSON.stringify(item)}))
 expect(()=>selectRetainedSource(rows)).not.toThrow()
 expect(selectRetainedSource(rows).state).toBe('equivalent-latest')
})
