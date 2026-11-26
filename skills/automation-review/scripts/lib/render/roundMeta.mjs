// The round part of the report header (SPEC D2 "Visible everywhere"): platform version and round, the pending
// jobs and the jobs not in this round. Pure; small by design (the lists are one line each). Run.json `round` in.
import { esc } from './escape.mjs'

const PENDING_REASONS = Object.freeze({ building: 'building', queued: 'queued', awaiting: 'waiting for its parent build' })

const pendingText = (p) => `${esc(p.job)}${p.build ? ` #${p.build}` : ''} (${PENDING_REASONS[p.reason] ?? esc(p.reason)})`

const notInRound = (round) => [
  ...(round.stragglers ?? []).map((s) => `${esc(s.job)} (${esc(s.reason)}${s.platformVersion ? ` ${esc(s.platformVersion)}` : ''})`),
  ...(round.excluded ?? []).map((e) => `${esc(e.job)} (${esc(e.reason)})`),
]

const line = (label, items) => (items.length > 0 ? [`<p class="muted"><b>${label}</b> ${items.join(', ')}</p>`] : [])

/** The header paragraph pieces for a run with a round (none for a legacy run without one). */
export const roundHeaderParts = (round) => (round?.roundId ? [`Platform version <b>${esc(round.platformVersion)}</b> (round ${esc(round.roundId)})`] : [])

/** The paragraphs after the meta line: pending jobs, jobs not in this round. */
export const roundLines = (round) => (round ? [...line('Pending jobs', (round.pending ?? []).map(pendingText)), ...line('Not in this round', notInRound(round))] : [])
