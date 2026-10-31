import { it, expect } from 'vitest'
import { scenario } from './fixtures/equal-clock.mjs'
import { supplied, retainLegacy } from './fixtures/admission-authority.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { retainedPrs } from '../../../lib/dashboard/pr-measures/last-good.mjs'
import { captureGithub } from '../../../lib/dashboard/pr-measures/capability.mjs'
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
