import { executionRules } from './qa-browser-test/executionRules.mjs'
import { initRules } from './qa-browser-test/initRules.mjs'
import { planRules } from './qa-browser-test/planRules.mjs'
import { reportRules } from './qa-browser-test/reportRules.mjs'
import { stages } from './qa-browser-test/stages.mjs'

export { stages }

export const rules = [
  ...initRules,
  ...planRules,
  ...executionRules,
  ...reportRules,
]

export default {
  id: 'qa-browser-test',
  pathPrefix: 'output/qa-browser-test/',
  docsRef: {
    path: 'skills/qa-browser-test/docs/workflow-diagram.html',
    asOf: '2026-06-13',
  },
  stages,
  rules,
}
