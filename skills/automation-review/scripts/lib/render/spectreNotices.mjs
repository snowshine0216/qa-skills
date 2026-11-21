// The page's "Spectre images" notice (F1i): one sentence per case whose screenshot mismatches
// lack some of their Spectre images, from run.json gather.spectre (report.mjs gatherRecord).
// The card's shots still carry each shot's reason; this makes the gap visible at the top of
// the report, e.g. a second run of the day whose Spectre runs were purged in between. A case whose
// shots were all copied from an earlier run (savedFrom) has nothing missing, so no notice. Pure.

const isMissing = (shot) => shot.images < 3
const distinct = (items) => [...new Set(items)]

const byCase = (shots) => shots.reduce((acc, s) => new Map(acc).set(s.caseId, [...(acc.get(s.caseId) ?? []), s]), new Map())

// Shots copied from an earlier run (savedFrom, F1i) are complete; they are counted when some others are not.
const reusedPart = (shots) => {
  const reused = shots.filter((s) => s.savedFrom)
  return reused.length === 0 ? '' : `; ${reused.length} reused from ${distinct(reused.map((s) => s.savedFrom)).join(', ')}`
}

const caseNotice = (shots) => {
  const missing = shots.filter(isMissing)
  const { tcId, job, build } = shots[0]
  const reasons = distinct(missing.map((s) => s.reason).filter(Boolean)).join('; ')
  return `${tcId} (${job} #${build}): ${missing.length} of ${shots.length} screenshot mismatches have no Spectre images${reusedPart(shots)}.${reasons ? ` ${reasons}` : ''}`
}

/** @param {object[]} shots run.json gather.spectre @returns {string[]} */
export const spectreNotices = (shots = []) =>
  [...byCase(shots).values()].filter((own) => own.some(isMissing)).map(caseNotice)
