// Which pipeline produced a pipeline-tc row (SPEC-scorecard-areview §1, §3). Pure. Grok rows carry no
// facts.origin (a missing origin is grok); automation-review rows carry 'areview'.
export const GROK_ORIGIN = 'grok'
export const AREVIEW_ORIGIN = 'areview'

export const originOf = (row) => row?.facts?.origin ?? GROK_ORIGIN

export const isOrigin = (origin) => (row) => originOf(row) === origin
