// The owner-review close → one human-effort entry (activity plan-review). Pure. The round is r<k>,
// where k counts the owner-review stage close records in the trace after the close was written, so
// the first review cycle is r1 and each re-review adds one. The wrapper (../stage.mjs) does the I/O.
const REVIEW_STAGE = 'owner-review'

const isReviewClose = (record) =>
  record?.kind === 'stage' && record.stage === REVIEW_STAGE && record.lifecycle === 'close'

export const ownerReviewCloses = (records) => records.filter(isReviewClose).length

export const reviewRoundOf = (records) => `r${ownerReviewCloses(records)}`

/** → the buildEffortEntry arguments for one owner-review close. */
export const reviewEffortArgs = ({ records, minutes, at }) => ({
  at, skill: 'qa-test-plan', activity: 'plan-review', minutes, round: reviewRoundOf(records), note: null,
})
