export const TITLE = 'Customer Defect Triage'
export const LIVE_VIEW = 'Live triage'
export const SUMMARY_VIEW = 'End-of-day summary'
export const JOURNAL_VIEW = 'Audit journal'
export const NOT_ACTIVE = 'Not active triage'
export const MOVED_OUT = 'Moved out of source projects'
export const NO_COMMENTS = 'No comments yet'
export const CARRIED_FORWARD = 'Carried forward since prior summary'
export const WINDOW_LABEL = '00:00–18:00 Asia/Shanghai'
export const TIMEZONE = 'Asia/Shanghai'
export const ALL_TICKETS = 'All tickets'
export const ESCALATED = 'Escalated'
export const AI_PROPOSED = 'Unscheduled · AI proposed'
export const AI_PROPOSED_DISPLAY = 'AI proposed'
export const NEEDS_REVIEW = 'Unscheduled · Needs human review'
export const NEEDS_REVIEW_DISPLAY = 'Needs Human review'
export const ATTENTION = 'Needs AI or human schedule'
export const NO_PROGRESS = 'No progress ≥14 days'
export const SUMMARY_KEYS = Object.freeze([ESCALATED, AI_PROPOSED, NEEDS_REVIEW, NO_PROGRESS])
export const PROCESSING_ALL = 'all'
export const PROCESSING_LIVE = 'live'
export const PROCESSING_PROCESSED = 'processed'
export const PROCESSING_NONE = 'none'
export const PROCESSING_UNRESOLVED = 'unresolved'
export const PROCESSING_UNSEEN = 'unseen'
export const PROCESSING_LABELS = Object.freeze([
  [PROCESSING_ALL, 'All tickets'],
  [PROCESSING_LIVE, 'Active triage only'],
  [PROCESSING_PROCESSED, 'Has rostered QE comment'],
  [PROCESSING_NONE, 'No rostered QE comment'],
  [PROCESSING_UNSEEN, 'No user has processed'],
  [PROCESSING_UNRESOLVED, 'Processing evidence incomplete'],
])
export const CATEGORY_ALL = ''
export const CATEGORY_OPTIONS = Object.freeze([
  ESCALATED, AI_PROPOSED, NEEDS_REVIEW, NOT_ACTIVE, MOVED_OUT,
])
export const PROCESSING_KNOWN = 'QE processing known'
export const PROCESSING_NONE_LABEL = 'No rostered QE comment'
export const PROCESSING_INCOMPLETE = 'Processing evidence incomplete'
