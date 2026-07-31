import { promptSidecar } from './shared.mjs'

export const draftRules = [
  // -- root-level phase-tagged single-pass LLM outputs + .prompt.txt sidecars --
  [/^phase1_(jira|confluence|github|figma)_output\.md$/, (match) => ({
    stageId: 'phase1',
    typeLabel: `${match[1]} source-family subagent raw output`,
    agentHint: `${match[1]}-source-family`,
    promptRef: promptSidecar(match.input),
  })],
  [/^phase1_(jira|confluence|github|figma)_output\.md\.prompt\.txt$/, (match) => ({
    stageId: 'phase1',
    typeLabel: `Prompt for the ${match[1]} source-family subagent`,
    agentHint: `${match[1]}-source-family`,
    promptRef: '',
  })],
  [/^phase3_output\.md$/, (match) => ({
    stageId: 'phase3',
    typeLabel: 'Coverage ledger deep-research agent raw output',
    agentHint: 'general-purpose (phase3 sub-agent)',
    promptRef: promptSidecar(match.input),
  })],
  [/^phase3_output\.md\.prompt\.txt$/, () => ({
    stageId: 'phase3',
    typeLabel: 'Prompt for the phase3 coverage-ledger sub-agent',
    agentHint: 'general-purpose (phase3 sub-agent)',
    promptRef: '',
  })],
  [/^phase4a_output_r(\d+)\.md$/, (match) => ({
    stageId: 'phase4a',
    typeLabel: `Candidate draft synthesizer raw output (round ${match[1]})`,
    agentHint: 'general-purpose (phase4a sub-agent)',
    promptRef: promptSidecar(match.input),
  })],
  [/^phase4a_output_r\d+\.md\.prompt\.txt$/, () => ({
    stageId: 'phase4a',
    typeLabel: 'Prompt for the phase4a candidate-draft sub-agent',
    agentHint: 'general-purpose (phase4a sub-agent)',
    promptRef: '',
  })],
  [/^phase4a_subcategory_breakdown\.json$/, () => ({
    stageId: 'phase4a',
    typeLabel: 'Subcategory breakdown used to shard the candidate draft',
    agentHint: 'general-purpose (phase4a sub-agent)',
    promptRef: '',
  })],
  [/^phase4b_output_r(\d+)\.md$/, (match) => ({
    stageId: 'phase4b',
    typeLabel: `Top-category grouper raw output (round ${match[1]})`,
    agentHint: 'general-purpose (phase4b sub-agent)',
    promptRef: promptSidecar(match.input),
  })],
  [/^phase4b_output_r\d+\.md\.prompt\.txt$/, () => ({
    stageId: 'phase4b',
    typeLabel: 'Prompt for the phase4b top-category sub-agent',
    agentHint: 'general-purpose (phase4b sub-agent)',
    promptRef: '',
  })],
  [/^phase5a_review_output_r(\d+)\.md$/, (match) => ({
    stageId: 'phase5a',
    typeLabel: `qa-reviewer + qa-refactor review/refactor round output (round ${match[1]})`,
    agentHint: 'qa-reviewer + qa-refactor',
    promptRef: promptSidecar(match.input),
  })],
  [/^phase5a_review_output_r\d+\.md\.prompt\.txt$/, () => ({
    stageId: 'phase5a',
    typeLabel: 'Prompt for the phase5a reviewer/refactor round',
    agentHint: 'qa-reviewer + qa-refactor',
    promptRef: '',
  })],
  [/^phase5b_review_output_r(\d+)(_reconciled)?\.md$/, (match) => ({
    stageId: 'phase5b',
    typeLabel: `Checkpoint reviewer + refactor round output${match[2] ? ' (reconciled)' : ''} (round ${match[1]})`,
    agentHint: 'qa-reviewer + qa-refactor',
    promptRef: promptSidecar(match.input),
  })],
  [/^phase5b_review_output_r\d+(_reconciled)?\.md\.prompt\.txt$/, () => ({
    stageId: 'phase5b',
    typeLabel: 'Prompt for the phase5b checkpoint reviewer/refactor round',
    agentHint: 'qa-reviewer + qa-refactor',
    promptRef: '',
  })],
  [/^phase6_output_r(\d+)\.md$/, (match) => ({
    stageId: 'phase6',
    typeLabel: `Quality-refactor final-synthesis raw output (round ${match[1]})`,
    agentHint: 'general-purpose (phase6 sub-agent)',
    promptRef: promptSidecar(match.input),
  })],
  [/^phase6_output_r\d+\.md\.prompt\.txt$/, () => ({
    stageId: 'phase6',
    typeLabel: 'Prompt for the phase6 quality-refactor sub-agent',
    agentHint: 'general-purpose (phase6 sub-agent)',
    promptRef: '',
  })],
  [/^objects_classifier_output\.md$/, (match) => ({
    stageId: 'phase7',
    typeLabel: 'qa-dep-classifier raw output (env inventory-reuse aware)',
    agentHint: 'qa-dep-classifier',
    promptRef: promptSidecar(match.input),
  })],
  [/^objects_classifier_output\.md\.prompt\.txt$/, () => ({
    stageId: 'phase7',
    typeLabel: 'Prompt for qa-dep-classifier',
    agentHint: 'qa-dep-classifier',
    promptRef: '',
  })],

  // -- rejected attempts (archived before a retry) ---------------------------
  [/^(.+)\.rejected-\d{8}_\d{6}Z$/, (match) => {
    const parent = match[1]
    const note = ' This rejected attempt has no separate preserved prompt - the sibling .prompt.txt path is overwritten by each retry, so only the final (accepted) attempt’s prompt survives on disk.'
    if (parent.startsWith('phase5a_review_output')) {
      return {
        stageId: 'phase5a',
        typeLabel: `Rejected attempt of ${parent} (archived by validator failure).${note}`,
        agentHint: 'qa-reviewer + qa-refactor',
        promptRef: '',
      }
    }
    if (parent.startsWith('phase6_output')) {
      return {
        stageId: 'phase6',
        typeLabel: `Rejected attempt of ${parent} (archived by validator failure).${note}`,
        agentHint: '',
        promptRef: '',
      }
    }
    return {
      stageId: CROSS_PHASE,
      typeLabel: `Rejected attempt of ${parent}.${note}`,
      agentHint: '',
      promptRef: '',
    }
  }],

  // -- drafts/ ----------------------------------------------------------------
  [/^drafts\/qa_plan_phase4_5_r(\d+)\.md$/, (match) => ({
    stageId: 'phase4_5',
    typeLabel: `Draft after XF-reservoir merge (round ${match[1]})`,
    agentHint: 'qa-xf-auditor',
    promptRef: '',
  })],
  [/^drafts\/qa_plan_phase4a_r(\d+)\.md$/, (match) => ({
    stageId: 'phase4a',
    typeLabel: `Candidate draft (promoted from phase4a_output, round ${match[1]})`,
    agentHint: 'general-purpose (phase4a sub-agent)',
    promptRef: '',
  })],
  [/^drafts\/qa_plan_phase4b_r(\d+)\.md$/, (match) => ({
    stageId: 'phase4b',
    typeLabel: `Top-category draft (round ${match[1]})`,
    agentHint: 'general-purpose (phase4b sub-agent)',
    promptRef: '',
  })],
  [/^drafts\/qa_plan_phase5a_r(\d+)\.md$/, (match) => ({
    stageId: 'phase5a',
    typeLabel: `Draft after review/refactor round ${match[1]}`,
    agentHint: 'qa-reviewer + qa-refactor',
    promptRef: '',
  })],
  [/^drafts\/qa_plan_phase5b_r(\d+)(_reconciled)?\.md$/, (match) => ({
    stageId: 'phase5b',
    typeLabel: `Draft after checkpoint refactor${match[2] ? ' (reconciled)' : ''} (round ${match[1]})`,
    agentHint: 'qa-reviewer + qa-refactor',
    promptRef: '',
  })],
  [/^drafts\/qa_plan_phase6_r(\d+)\.md$/, (match) => ({
    stageId: 'phase6',
    typeLabel: `Draft after quality refactor (pre-promotion, round ${match[1]})`,
    agentHint: 'general-purpose (phase6 sub-agent)',
    promptRef: '',
  })],

  // -- eval/ -------------------------------------------------------------------
  [/^eval\/phase(4a|4b|5a|5b|6)_post_validation\.json$/, (match) => {
    const phaseMap = { '4a': 'phase4a', '4b': 'phase4b', '5a': 'phase5a', '5b': 'phase5b', '6': 'phase6' }
    return {
      stageId: phaseMap[match[1]],
      typeLabel: `Post-validation gate result for phase ${match[1]} (latest round only - overwritten each round)`,
      agentHint: '',
      promptRef: '',
    }
  }],
  [/^eval\/phase5a_refactor_r(\d+)\.md$/, (match) => ({
    stageId: 'phase5a',
    typeLabel: `qa-refactor's own round-${match[1]} rewrite log`,
    agentHint: 'qa-refactor',
    promptRef: '',
  })],

]
