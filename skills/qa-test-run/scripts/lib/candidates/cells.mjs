import { plainCell, tableCells } from '../../../../../lib/qa-plans/tableCells.mjs'
const delimiters = ['`', '__', '**']
const represent = (value, delimiter) => value.replace(/(\\*)\|/g, (_, slashes) =>
  (slashes.length % 2 ? delimiter + slashes + delimiter : slashes) + '\\|')
function retainsMeaning(encoded, intended) {
  const cells = tableCells('| ' + encoded + ' |')
  return cells.length === 1 && plainCell(cells[0]) === intended
}
const protectMarkup = value => value.replace(/__([^_]+)__/g, '____$1____')
  .replace(/\*\*([^*]+)\*\*/g, '****$1****').replace(/`([^`]+)`/g, '``$1``')
// Requests normalize once at entry; this encoder receives their intended semantic value.
export function encodeCandidateMeaning(intended) {
  const forms = [intended, protectMarkup(intended)].flatMap(value =>
    [value, ...delimiters.map(marker => marker + value + marker),
      ...delimiters.map(marker => marker + ' ' + value + ' ' + marker)])
  for (const value of forms) for (const delimiter of delimiters) {
    const encoded = represent(value, delimiter)
    if (retainsMeaning(encoded, intended)) return encoded
  }
  throw new Error('CANDIDATE_CELL_INVALID')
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
