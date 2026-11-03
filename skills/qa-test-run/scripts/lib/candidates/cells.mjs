import { plainCell, tableCells } from '../../../../../lib/qa-plans/tableCells.mjs'
function retainsMeaning(encoded, intended) {
  const cells = tableCells('| ' + encoded + ' |')
  return cells.length === 1 && plainCell(cells[0]) === intended
}
function underlineInverse(value) {
  const tokens = value.match(/_+|[*|]|[^_*|]+/g) ?? []
  const state = tokens.reduce((state, token) => {
    if (/^_+$/.test(token)) return { ...state, underscores: token.length }
    const boundary = '_'.repeat(state.underscores + (state.started ? 4 : 2))
    return { text: state.text + boundary + token, underscores: 0, started: true }
  }, { text: '', underscores: 0, started: false })
  return state.text + '_'.repeat(state.underscores + 2)
}
// Invert the reader stages in reverse order; the padding protects literal emphasis.
function representMeaning(intended) {
  const underline = underlineInverse(' ' + intended + ' ')
  const code = '`' + underline.replace(/`+/g, run => run + '``') + '`'
  return code.replace(/\|/g, '\\|')
}
// Requests normalize once at entry; never normalize their intended meaning again.
export function encodeCandidateMeaning(intended) {
  const compact = intended.replace(/\|/g, '\\|')
  return retainsMeaning(compact, intended) ? compact : representMeaning(intended)
}
// Retain the raw-input helper's established normalization contract for direct callers.
export const encodeCandidateCell = raw => encodeCandidateMeaning(plainCell(raw))
const labels={verdict:'Verdict',reason:'Reason',jira:'Jira',severity:'Severity'}
function span(line,column) {
 const start=line.search(/\S/),end=line.trimEnd().length,pipes=[]
 let escaped=false
 for(let index=start;index<end;index+=1){
  if(!escaped && line[index]==='|')pipes.push(index)
  escaped=!escaped && line[index]==='\\'
 }
 const leading=line[start]==='|',dividers=pipes.filter(index=>index!==start || !leading)
 const starts=[leading?start+1:start,...dividers.map(index=>index+1)]
 return [starts[column],dividers[column]??end]
}
export const appendClockCell=line=>/\|\s*$/.test(line)?line.replace(/\|\s*$/,'|  |'):`${line} |  |`
export function editHumanCells(row,changes) {
 const edits=Object.entries(changes).map(([key,value])=>{
  const [start,end]=span(row.rawLine,row.source.columns[labels[key]])
  const original=row.rawLine.slice(start,end)
  const text=original.match(/^\s*/)[0]+encodeCandidateMeaning(value)+(original.trim()?original.match(/\s*$/)[0]:' ')
  return {start,end,text}
 }).sort((a,b)=>b.start-a.start)
 const line=edits.reduce((text,edit)=>text.slice(0,edit.start)+edit.text+text.slice(edit.end),row.rawLine)
 return Object.hasOwn(row.source.columns,'First recorded at')?line:appendClockCell(line)
}
