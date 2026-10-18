// Lesson promotion boundary (AC35). Only accepted reviewed lessons call the
// knowledge owner; rejected/unaccepted never publish. Gap-miner stays gated.
export function planPromotions(lessons = []) {
  let promotions = [], rejected = []
  for (const lesson of lessons) {
    if (lesson.decision === 'accept' && lesson.review === 'accepted' && lesson.article?.id) {
      promotions = [...promotions, { lessonId: lesson.lessonId, revisionId: lesson.revisionId, digest: lesson.digest,
        state: 'promoted', article: lesson.article }]
    } else {
      rejected = [...rejected, { lessonId: lesson.lessonId, published: false, decision: lesson.decision }]
    }
  }
  return { promotions, rejected }
}

export function gapMinerGate(request) {
  if (request?.plan && request?.defectsReport) return { invoked: true, reason: null }
  return { invoked: false, reason: 'plan-and-defects-report-required' }
}
