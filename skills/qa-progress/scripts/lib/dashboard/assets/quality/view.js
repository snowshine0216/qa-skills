{
const h=value=>globalThis.qaReviewRenderer.escape(value??'Unavailable')
const json=value=>h(JSON.stringify(value??null))
function facts(summary) {
 if(!summary)return '<p>Candidate evidence is unavailable.</p>'
 return `<p class="quality-primary"><strong>${h(summary.display)}</strong><span>Candidate precision · ${h(summary.status)}</span></p>
 <p><b>${h(summary.k)} / ${h(summary.n)} adjudicated candidates</b> · ${h(summary.awaiting)} awaiting · ${h(summary.invalid)} invalid adjudications</p>
 <p>Wilson 95% · ${h(summary.interval?.display??'Unavailable (no adjudicated denominator)')}</p>
 <p class="qualification">Retained eligible candidates. Exhaustive population ${['complete','complete-empty'].includes(summary.status)?'proved':'unknown'}; ${h(summary.qualification??'coverage is independently qualified')}.</p>`
}
const notSetUp=setup=>globalThis.qaSetupLine?.step(setup,'candidate-quality')??null
const setUpLine=step=>globalThis.qaSetupLine.line(step,'Candidate quality')
function card(data,setup){const step=notSetUp(setup);if(step)return `<article class="metric-card quality-card" data-area-card="feature-testing">${setUpLine(step)}</article>`;return `<article class="metric-card quality-card" data-area-card="feature-testing"><div class="card-head"><span>CANDIDATE QUALITY</span><span>First recorded cohort</span></div><h3>Human adjudication</h3>${facts(data?.span)}</article>`}
function candidate(row){return `<details class="quality-candidate"><summary>${h(row.run)} / ${h(row.id)} · ${h(row.value?.verdict||'awaiting')}</summary>
 <p>First recorded ${h(row.firstRecordedAt??'Unproven legacy clock')} · observed ${h(row.observedAt)}</p>
 <p>Technical assessment ${h(row.technicalAssessment)} · human verdict ${h(row.value?.verdict||'awaiting')} · verdict reason ${h(row.value?.reason||'none')}</p>
 <p>Jira link ${h(row.jira||'none')} · linkage confidence ${h(row.linkageConfidence)} · qualification ${h(row.code??row.qualification??'native clock and finding bound')}</p>
 <p>Run/candidate lineage ${json(row.lineage)} · exact clock proof ${json(row.proof)}</p>
 <p class="hash">Report SHA-256 ${h(row.sourceHash)} · finding SHA-256 ${h(row.findingHash)}</p>
 <details><summary>Retained raw source branches and original references</summary><pre>${json(row.sourceReferences??row.revisions)}</pre></details>
 <button type="button" data-record-id="${encodeURIComponent(row.recordId)}">Review ${h(row.id)} verdict</button></details>`}
function affectedCounts(impact){
 return Object.entries(impact??{}).map(([category,count])=>`${h(category==='total'?'M12':category==='escaped'?'M13':category)} ${h(count)}`).join(' · ')
}
function membershipSources(membership){
 if(!membership)return ''
 const observations=membership.history??[...(membership.previous??[]),...(membership.current??[])]
 return `<details><summary>Membership source observations</summary><ul>${observations.map(source=>`<li>${h(source.observedAt)} · ${source.listed===undefined?'retained reference':source.listed?'listed':'not listed in this captured read'}<br><a href="/api/evidence?id=${encodeURIComponent(source.id??'')}">${h(source.path)}</a><br>SHA-256 ${h(source.sha256)}</li>`).join('')}</ul></details>`
}
function qualificationSources(sources){
 return `<ul>${(sources??[]).map(source=>`<li><a href="/api/evidence?id=${encodeURIComponent(source.id??'')}">${h(source.path)}</a> · SHA-256 ${h(source.sha256)} · observed ${h(source.observedAt)}</li>`).join('')}</ul>`
}
const LEDGER_NAMES={'ai-close-confirmations':'AI-close owner answers','ai-label-confirmations':'AI-label owner answers'}
// D4: a never-created answer ledger is an empty answer set with its setup step, not a partial.
function ledgers(summary){
 return (summary?.ledgers??[]).filter(ledger=>ledger.state==='not-created').map(ledger=>`<p class="attribution-ledger" data-ledger="${h(ledger.family)}"><b>${h(LEDGER_NAMES[ledger.family]??ledger.family)}: ${h(ledger.answers)} owner answers recorded</b> · ${h(ledger.action)}</p>`).join('')
}
function answerQualifications(summary){
 const unjoined=summary.unjoinedAnswers??[],gaps=summary.coverage?.gaps??[],scopes=summary.coverage?.scopes??[]
 if(!unjoined.length&&!gaps.length&&!scopes.length)return ''
 return `<details class="attribution-qualification"><summary>Owner answer association and source coverage evidence</summary>
 <p>Unproven identity or created cohort does not establish another distinct issue or an estimated count impact. Effective negative answers contribute no positive attribution.</p>
 ${unjoined.map(answer=>`<article><b>${h(answer.key)}</b> · ${h(answer.code)} · ${h(answer.contribution)}<p>${h(answer.reason)}</p><pre>${json(answer)}</pre>${qualificationSources((answer.answers??[]).flatMap(entry=>entry.capture?[entry.capture]:[]))}</article>`).join('')}
 ${gaps.map(gap=>`<article><b>${h(gap.key??'Source')}</b> · ${h(gap.code)}<pre>${json(gap)}</pre>${qualificationSources(gap.sources)}</article>`).join('')}
 <details><summary>Applicable acquisition scopes and maximal source observations</summary>${scopes.map(scope=>`<article><pre>${json(scope.scope)}</pre><p>${h(scope.status)}</p>${qualificationSources(scope.sources)}</article>`).join('')}</details></details>`
}
function issues(summary){
 if(!summary)return '<p>Issue attribution source unavailable.</p>'
 return `<div class="attribution-counts"><p><b>M12 ${h(summary.total)}</b> distinct issue${summary.total===1?'':'s'} · ${h(summary.status)}</p><p><b>M13 ${h(summary.escaped)}</b> escaped distinct issues</p></div>
 <p>Discovered ${h(summary.discovered)} · filed ${h(summary.filed)} · assisted ${h(summary.assisted)} · fix confirmation ${h(summary.fixConfirmation)}. Categories overlap; M12 is their union.</p>
 <p>Membership: Jira createdAt. Knowledge cutoff ${h(summary.knowledgeCutoff === undefined ? 'see declared range cutoff above' : summary.knowledgeCutoff??'Unavailable (no attribution source)')}. D miss check ${h(summary.missCheck?.answered)} / ${h(summary.missCheck?.eligible)} eligible questions answered; source coverage ${h(summary.coverage?.status??'unknown')}.</p>
 ${ledgers(summary)}<p class="qualification">Read-only attribution. Candidate and TC populations use separate clocks and units. Unknown source coverage does not establish a zero census.</p>
 <ul>${[...(summary.conflicts??[]),...(summary.gaps??[]),...(summary.coverage?.gaps??[])].map(gap=>`<li>${h(gap.key??gap.id??'Source')} · ${h(gap.code)}${gap.impact?` · Affected counts: ${affectedCounts(gap.impact)}`:''}</li>`).join('')}</ul>
 ${answerQualifications(summary)}<details><summary>Distinct issue contributors and original evidence</summary>${(summary.rows??[]).map(row=>`<article class="attribution-issue"><b>${h(row.key)}</b> · ${h(row.identity)}<p>Aliases ${json(row.aliases)} · created ${h(row.createdAt)} · observed ${h(row.observedAt)}</p><p>Current source status ${h(row.status)} · labels ${json(row.labels)} · owner D/R revisions ${h(row.dAnswer?.revisionId)} / ${h(row.rAnswer?.revisionId)} · Jira label write ${h(row.writeState??'unknown')}</p><p>Historical contribution retained · Current membership ${h(row.currentMembership?.state??'unknown')}</p>${membershipSources(row.currentMembership)}<p>Native answer source ${h(row.dAnswer?.snapshot?.sourceRef??row.rAnswer?.snapshot?.sourceRef)} · answer knowledge ${h(row.dAnswer?.recordedAt??row.rAnswer?.recordedAt)}</p></article>`).join('')}</details>`
}
function issueCard(data){const s=data?.span;return `<article class="metric-card quality-card" data-area-card="feature-testing"><div class="card-head"><span>ISSUE ATTRIBUTION</span><span>Created cohort</span></div><h3>Distinct issues</h3><p>M12 <b>${h(s?.total)}</b> · M13 <b>${h(s?.escaped)}</b></p><p>${h(s?.status)} · read-only · overlapping signals retain explicit conflicts</p></article>`}
// M2: daily cohorts are a line; an unknown day is a gap, not a row of words.
const cohortPoint=(day,attribution)=>{
 const unknown=day.status==='unknown'
 if(attribution)return {date:day.date,value:unknown?null:day.total,title:`${day.date}: M12 ${day.total} · M13 ${day.escaped} distinct issues · ${day.status}`}
 return {date:day.date,value:unknown||!day.n?null:Math.round(day.k/day.n*100),title:`${day.date}: ${day.display} · ${day.k} / ${day.n} candidates · ${day.awaiting} awaiting · ${day.status}`}
}
function trends(data,attribution,setup){const step=attribution?null:notSetUp(setup);if(step)return `<article class="trend-chart quality-card" data-area-card="feature-testing">${setUpLine(step)}</article>`
 const points=(data?.days??[]).map(day=>cohortPoint(day,attribution))
 return `<article class="trend-chart quality-card" data-area-card="feature-testing"><header><h3>${attribution?'Distinct issue attribution':'Candidate precision'}</h3><span>${attribution?'M12 distinct issues per created day':'% true per first-recorded day'}</span></header>${globalThis.qaTrendChart?.lineChart({label:attribution?'Daily distinct issue attribution':'Daily candidate precision',points})??''}</article>`}
function dayHtml(day,areas,metrics,setup){
 if(!areas.some(area=>area.id==='feature-testing'))return ''
 return `${metrics.includes('candidate-quality')&&!notSetUp(setup)?`<section class="quality-day"><h3>Candidate first-recorded cohort</h3>${facts(day.quality)}${(day.quality?.rows??[]).map(candidate).join('')}</section>`:''}${metrics.includes('issue-attribution')?`<section class="quality-day"><h3>Distinct issue attribution · created cohort</h3>${issues(day.attribution)}</section>`:''}`
}
function render(quality,attribution,document,showQuality,showAttribution,setup){
 const q=document.getElementById('quality-range'),a=document.getElementById('attribution-range'),step=notSetUp(setup)
 if(q){q.hidden=!showQuality;if(showQuality&&step){q.innerHTML=setUpLine(step)}else if(showQuality)q.innerHTML=`<header><p class="eyebrow">FEATURE TESTING · CANDIDATES</p><h2>Candidate quality</h2></header>${facts(quality?.span)}<p>Current native source read ${h(quality?.sourceRead?.state??'not synchronized')} · read at ${h(quality?.sourceRead?.readAt)}. Retained values keep their original observation clocks.</p>${(quality?.span.rows??[]).map(candidate).join('')}<details><summary>Untimed / qualified candidates</summary>${(quality?.qualified??[]).map(candidate).join('')}</details>`}
 if(a){a.hidden=!showAttribution;if(showAttribution)a.innerHTML=`<header><p class="eyebrow">CREATED COHORT · DISTINCT ISSUES</p><h2>Issue attribution</h2></header><p>Current attribution source read ${h(attribution?.sourceRead?.state??'not synchronized')} · read at ${h(attribution?.sourceRead?.readAt)}.</p>${issues(attribution?.span)}`}
}
function recordHtml(record){
 const row=record.sourceRevisions?.find(revision=>record.selection?.candidates?.some(candidate=>candidate.revision===revision.revision))?.item?.candidate
 return `<p class="qualification">Only human verdict and its associated reason are correctable. Identity, clock, technical assessment, source status and attribution remain read-only.</p><dl class="record-values"><dt>First recorded (immutable)</dt><dd>${h(row?.firstRecordedAt??'Unproven legacy clock')}</dd><dt>Clock proof</dt><dd>${json(row?.proof)}</dd><dt>Feature/run/candidate</dt><dd>${h(row?.run)} / ${h(row?.id)}</dd><dt>Technical assessment</dt><dd>${h(row?.technicalAssessment)}</dd><dt>Raw human verdict / reason</dt><dd>${json(record.rawValue)}</dd><dt>Effective human verdict / reason</dt><dd>${json(record.effectiveValue)}</dd><dt>Finding / linkage confidence</dt><dd>${h(row?.finding)} · ${h(row?.linkageConfidence)}</dd><dt>Native lineage</dt><dd>${json(row?.lineage)}</dd><dt>Observed</dt><dd>${h(record.observedAt)}</dd><dt>Source SHA-256</dt><dd class="hash">${h(record.evidence?.sourceSha256)}</dd><dt>Finding SHA-256</dt><dd class="hash">${h(row?.findingHash)}</dd></dl>`
}
globalThis.qaQualityView={render,card,issueCard,trends,dayHtml,recordHtml}
}
