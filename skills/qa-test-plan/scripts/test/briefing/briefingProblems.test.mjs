import { describe, expect, it } from 'vitest';
import { briefingProblems, REQUIRED_BRIEFING_HEADINGS } from '../../lib/briefing/briefingProblems.mjs';

const plan = [
  '# Demo plan',
  'Status: skeleton',
  '> New to this feature? Read [briefing.md](briefing.md) first.',
  '## Open questions',
  '2. Which build carries the change? Affects TC-02.',
  '## Assumptions',
  '- Q1 (scope): in. Supplied by owner.',
  '## Scope',
].join('\n');

const briefing = [
  '# Demo briefing',
  '## The feature in 2 minutes',
  '- What it does.',
  '## ★ Must-know',
  '1. Defaults are placeholders. TC-01.',
  '## Align with developers',
  '| # | Ask | Why | Plan link |',
  '|---|---|---|---|',
  '| 1 | Which build? | Blocks start | Q2, TC-02 |',
  '## ⚠ Risks to watch',
  '- **Data loss.** Reopen after save. TC-01, TC-02.',
  '## Objects to provide',
  '- Pending detailed stage.',
].join('\n');

const caseIds = ['TC-01', 'TC-02'];

describe('briefingProblems', () => {
  it('accepts a briefing whose sections and references resolve against the plan', () => {
    expect(briefingProblems({ planText: plan, briefingText: briefing, caseIds })).toEqual([]);
  });

  it('requires the plan to link the briefing', () => {
    const unlinked = plan.replace('[briefing.md](briefing.md)', 'the briefing');
    expect(briefingProblems({ planText: unlinked, briefingText: briefing, caseIds }))
      .toEqual(['test-plan.md does not link briefing.md']);
  });

  it.each(REQUIRED_BRIEFING_HEADINGS)('reports the missing heading %s', heading => {
    const problems = briefingProblems({ planText: plan, briefingText: briefing.replace(heading, '## Other'), caseIds });
    expect(problems).toContain(`briefing.md is missing heading "${heading}"`);
  });

  it('reports case references that the plan does not contain', () => {
    const problems = briefingProblems({ planText: plan, briefingText: `${briefing}\n- See TC-09.`, caseIds });
    expect(problems).toEqual(['briefing.md references TC-09, which is not a plan case']);
  });

  it('accepts open-question numbers and answered Qn labels but reports unknown ones', () => {
    const problems = briefingProblems({ planText: plan, briefingText: `${briefing}\n- Q1, Q2 and Q7.`, caseIds });
    expect(problems).toEqual(['briefing.md references Q7, which is neither an open question nor an answered Qn in Assumptions']);
  });

  it('requires every risk bullet to point at covering cases', () => {
    const uncovered = briefing.replace('Reopen after save. TC-01, TC-02.', 'Reopen after save.');
    expect(briefingProblems({ planText: plan, briefingText: uncovered, caseIds }))
      .toEqual(['risk "- **Data loss.** Reopen after save." names no covering TC']);
  });
});
