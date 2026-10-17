// Pure attribution of reviewed planned component checks to exact patch hunks.
import { canonical } from '../spineEvidence/spineProjectionSchema.mjs'
function pathAtReference(ref, patch) {
  const line = /^line:(\d+)(?:-(\d+))?$/.exec(ref.locator)
  if (!line) return null
  const lines = String(patch).split('\n'); const index = Number(line[1])-1
  const end = Number(line[2] ?? line[1])
  if (index < 0 || index >= lines.length || end <= index || !ref.quote) return null
  const text = lines.slice(index, end).join('\n')
  const owners = []
  let path = null; let hunk = false
  for (let n=0;n<lines.length;n++) {
    const match=lines[n].match(/^diff --git a\/(.+?) b\/(.+)$/)
    if (match) { path=match[2];hunk=false }
    if (/^@@ /.test(lines[n])) hunk=true
    owners.push(hunk ? path : null)
  }
  const paths = new Set()
  for (let offset=text.indexOf(ref.quote);offset>=0;offset=text.indexOf(ref.quote,offset+1)) {
    const first = index + text.slice(0,offset).split('\n').length-1
    const last = first + ref.quote.split('\n').length
    const matched = owners.slice(first,last)
    if (!matched[0] || matched.some(owner=>owner!==matched[0])) return null
    paths.add(matched[0])
  }
  return paths.size===1 ? { path: [...paths][0] } : { path: null, ambiguous: paths.size>1 }
}
export function projectedUnitSuggestions(coverage, context) {
  const unitRows=[];const lineage=[];const unmintable=[]
  const inputs=context.verifiedInputs
  for (const row of coverage.strictProof.projection.rows.filter(row=>row.disposition==='executable')) {
    for (const check of row.planned_technical_checks ?? []) {
      if (check.probe.kind !== 'unit-component') continue
      const references=check.source_refs.map(ref=>{
        const group=context.sourceGroups.find(group=>group.source_id===ref.source_id && group.sha256===ref.sha256)
        const attribution=group && pathAtReference(ref,inputs.sourceBytesById[ref.source_id])
        return {group,ref,...attribution}
      })
      const targets=references.filter(reference=>reference.path)
      if (!targets.length) {
        const detail=references.some(reference=>reference.ambiguous) ? ': ambiguous quote matches multiple patch files' : ''
        unmintable.push({check_id:check.check_id,row_id:row.row_id,reason:`No exact attributable GitHub patch hunk/path${detail}; retained in source audit.`});continue
      }
      for (const {group,path,ref} of targets) {
        const repo=context.repoByChangeId[group.change_id]
        if (!repo) throw Object.assign(new Error(`AUTOMATION_PROVENANCE_INVALID: missing/conflicting repository for ${group.change_id} ${path}`),{code:'AUTOMATION_PROVENANCE_INVALID'})
        const item={change_id:group.change_id,repo,path,function:'—',cases:`${check.check_id}: ${canonical(check.assertions)}`,sentinel:'—',state:context.traceRows.find(item=>item.change_id===group.change_id).state.toLowerCase()}
        if (!unitRows.some(existing=>canonical(existing)===canonical(item))) unitRows.push(item)
        lineage.push({check_id:check.check_id,row_id:row.row_id,source_ref:structuredClone(ref),change_id:group.change_id,path,repo})
      }
    }
  }
  return {unitRows,lineage,unmintable}
}
