import { it, expect } from 'vitest'
import { scenario } from './fixtures/equal-clock.mjs'
import { supplied, retainLegacy } from './fixtures/admission-authority.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { retainedPrs } from '../../../lib/dashboard/pr-measures/last-good.mjs'
import { captureGithub } from '../../../lib/dashboard/pr-measures/capability.mjs'
import { scenario as crossScope, detail } from './fixtures/cross-reader-history.mjs'
import { qualifiedPr } from '../../../lib/dashboard/pr-measures/retained.mjs'
import { appendFamily } from './fixtures/history-cases.mjs'
import { calendar } from './fixtures/cross-reader-history.mjs'
for(const clock of ['2026-10-30T09:00:00Z','2026-10-30T04:00:00Z',null])
for(const fork of [false,true])it(`ignores retained local ${clock} ${fork?'fork':'answer'} before genuine selection/history/fallback`,async()=>{
 await scenario(async({root,dbPath,sync,evidence,transport,bytes})=>{
  const initial=await sync('initial'),before=bytes(),value=evidence()
  const input=structuredClone(value.sources[0].envelope.prEvidence),entry=input.entries.find(pr=>pr.number===1)
  input.entries=[entry];entry.observedAt=clock
  const answer=entry.confirmationHistory.at(-1)
  answer.snapshot.confirmed.tcsFixedCount=99;answer.digest='invented-digest'
  if(fork)entry.confirmationHistory.push({...structuredClone(answer),revisionId:'invented-branch',recordedAt:'invalid-time'})
  const descriptor=supplied(root,input,'local-forgery');retainLegacy(root,dbPath,descriptor,input)
  const data=readCalendarEvidence({dbPath}),calendar=projectCalendar({...data,range:calendarRange('2026-10-30','2026-10-30')})
  expect(calendar.pr).toEqual(initial.pr)
  expect(data.sources.some(source=>source.id===descriptor.id&&JSON.stringify(source.envelope.prEvidence)===JSON.stringify(input))).toBe(true)
  expect(retainedPrs(data,captureGithub(transport).descriptor).find(pr=>pr.number===1).confirmationHistory).toEqual(initial.pr.details[0].confirmationHistory)
  expect((await sync('after-forgery')).pr.span).toEqual(initial.pr.span)
  expect(bytes()).toEqual(before)
 })
})
it('does not label the first ambiguous captured scope as a complete confirmation history', async () => {
  await crossScope('root', async ({ sync, evidence, initial }) => {
    await sync('foreign-append')
    const input = evidence(), record = input.records[0]
    const candidates = record.sourceRevisions.map(row => ({ revision: row.revision, sourceId: row.sourceId,
      sourcePath: row.sourcePath, sourceSha256: row.sourceSha256 }))
    const ambiguous = { ...record, selection: { ...record.selection, state: 'ambiguous', currentRevision: null, candidates }, evidence: null }
    const value = qualifiedPr(ambiguous, input.sources).pr
    expect(value.confirmationHistory).toEqual(detail(initial).confirmationHistory)
    expect(value.historySelection.confirmation).toMatchObject({ state: 'ambiguous', sources: [] })
    expect(value.historySelection.confirmation.candidates.map(candidate => candidate.history)).toEqual(record.sourceRevisions.map(row => row.item.pr.confirmationHistory))
  })
})
it.each([1, 5])('keeps PR%s owner eligibility independent of foreign suggestion append and fork uncertainty', async number => {
  await crossScope('root', async ({ sync, evidence, initial, sourceRoot, transport }) => {
    const original = initial.pr.details.find(pr => pr.number === number)
    const appended = await sync('foreign-suggestion')
    const pr = appended.pr.details.find(pr => pr.number === number)
    expect(pr.confirmation.answer).toEqual(original.confirmation.answer)
    expect(pr.confirmation.state).toBe(number === 1 ? 'confirmed' : 'none')
    expect(pr.suggestionHistory).toEqual(original.suggestionHistory)
    expect(pr.historySelection.suggestion).toMatchObject({ state: 'ambiguous', sources: [] })
    expect(pr.historySelection.suggestion.candidates.map(candidate => candidate.history.length)).toEqual([1, 2])
    expect(pr.confirmationHistory).toEqual(original.confirmationHistory)
    expect(pr.historySelection.confirmation.state).toBe('complete')
    await appendFamily(sourceRoot, 'suggestion', number, { fetchedAt: '2026-10-30T06:00:00Z' }, 'independent-a-fork')
    transport.sourceRoot = sourceRoot
    const forked = await sync('same-answer-suggestion-fork'), input = evidence()
    const current = forked.pr.details.find(pr => pr.number === number)
    expect(current.confirmation.answer).toEqual(original.confirmation.answer)
    expect(current.suggestionHistory).toEqual(original.suggestionHistory)
    expect(current.historySelection.suggestion).toMatchObject({ state: 'ambiguous', sources: [] })
    expect(current.historySelection.suggestion.candidates.map(candidate => candidate.history))
      .toEqual(input.records.find(row => row.id === current.recordId).sourceRevisions.map(row => row.item.pr.suggestionHistory))
    expect(forked.pr.span).toEqual(initial.pr.span)
    const reversed = { ...input, sources: [...input.sources].reverse(), records: input.records.map(record => ({
      ...record, sourceRevisions: [...record.sourceRevisions].reverse() })) }
    const reverse = calendar(reversed)
    expect(reverse.pr.span).toEqual(forked.pr.span)
    expect(reverse.pr.details.find(pr => pr.number === number).suggestionHistory).toEqual(current.suggestionHistory)
  }, { family: 'suggestion', number, changes: { fetchedAt: '2026-10-30T05:00:00Z' } })
})
