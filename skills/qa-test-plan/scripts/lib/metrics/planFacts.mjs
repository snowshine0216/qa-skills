// The plan facts read from the feature folder now, for the last closed round's record
// (SPEC-plan-run-metrics M2). Read-only, synchronous, never throws.
// cases: the parsed plan's case count — the same parse and feature-folder confinement as
// lib/qa-plans/readPlan.mjs, done synchronously because the owner-review hook runs inside the
// synchronous stage.mjs main. null when the plan is absent or does not parse.
// questions: the open questions under the plan's `## Open questions` (questionCount.mjs); null when
// the section is missing, or when the plan is absent or does not parse.
// hasModel: a model/ folder or a formal/coverage.json exists.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { planCaseLinks } from '../../../../../lib/qa-plans/links.mjs'
import { parsePlan } from '../../../../../lib/qa-plans/parsePlan.mjs'
import { openQuestionCount } from './questionCount.mjs'

const confinedText = (realDir, path) => {
  const local = relative(realDir, realpathSync(path))
  if (local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local)) throw new Error(`${path} resolves outside the feature folder`)
  return readFileSync(path, 'utf8')
}

const NO_COUNTS = Object.freeze({ cases: null, questions: null })

const planCountsOf = (featureDir) => {
  try {
    const realDir = realpathSync(featureDir)
    const filePath = resolve(featureDir, 'test-plan.md')
    const text = confinedText(realDir, filePath)
    const caseFiles = Object.fromEntries(planCaseLinks(text, filePath)
      .map((target) => [target, confinedText(realDir, resolve(featureDir, target))]))
    const cases = parsePlan({ text, filePath, caseFiles }).cases.length
    return { cases, questions: openQuestionCount(text) }
  } catch {
    return NO_COUNTS
  }
}

/** featureDir → { cases, questions, hasModel } as the folder stands now. */
export const planFactsOf = (featureDir) => ({
  ...planCountsOf(featureDir),
  hasModel: existsSync(join(featureDir, 'model')) || existsSync(join(featureDir, 'formal', 'coverage.json')),
})
