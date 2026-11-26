// Pure ADF comment bodies for the qa-test-plan / qa-test-run Jira handoff. Mentions use real account ids only.
import { buildMentionNode } from '../jira/adf.mjs'

const text = (value) => ({ type: 'text', text: value })
const code = (value) => ({ type: 'text', text: value, marks: [{ type: 'code' }] })
const mention = ({ id, name }) => buildMentionNode(id, name)
const paragraph = (...content) => ({ type: 'paragraph', content })
const doc = (...content) => ({ version: 1, type: 'doc', content })

const greeting = (owner) => (owner ? [text('Hi '), mention(owner), text(', ')] : [text('QA Owner is not set on this issue. ')])
const cases = (n) => `${n} ${n === 1 ? 'case' : 'cases'}`

export const planFrozenComment = ({ key, owner, file, cases: n }) => doc(
  paragraph(...greeting(owner), text(`the QA plan skeleton for ${key} (${cases(n)}) is ready for your review.`)),
  paragraph(text('Package attached: '), code(file), text(' (the plan folder: test-plan.md, briefing.md, the frozen AI draft and any cases/ or model/ files).')),
  paragraph(text('Review briefing.md first. To approve, set '), code('Status: skeleton-approved'),
    text(' in test-plan.md or approve in the planning chat.')),
)

export const planApprovedComment = ({ key, file, cases: n }) => doc(
  paragraph(text(`The QA plan for ${key} is approved for execution (${cases(n)}).`)),
  paragraph(text('Approved package attached: '), code(file), text('.')),
)

export const runStartedComment = ({ owner, runId, status, from }) => doc(
  paragraph(...greeting(owner), text(`QA validation has started: status ${from ?? 'unknown'} → ${status}.`)),
  paragraph(text('Run: '), code(runId), text('. Results will follow when the run finishes.')),
)
