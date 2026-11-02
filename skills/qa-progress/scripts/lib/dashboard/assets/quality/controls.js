{
function render(document,record,value) {
 const candidate=record.kind==='feature-candidate'
 const fields=document.getElementById('candidate-fields');if(fields)fields.hidden=!candidate
 if(!candidate){document.getElementById('correction-value').required=true;return false}
 document.getElementById('script-fields').hidden=true
 const select=document.getElementById('correction-value')
 select.innerHTML=[['','Awaiting'],['real','Real'],['duplicate','Duplicate'],['false-alarm','False alarm'],['needs-info','Needs info']].map(([value,label])=>`<option value="${value}">${label}</option>`).join('')
 select.required=false;select.value=value?.verdict??''
 document.getElementById('candidate-verdict-reason').value=value?.reason??''
 return true
}
function read(document,record) {
 if(record?.kind!=='feature-candidate')return null
 return {verdict:document.getElementById('correction-value').value,reason:document.getElementById('candidate-verdict-reason').value}
}
globalThis.qaQualityControls={render,read}
}
