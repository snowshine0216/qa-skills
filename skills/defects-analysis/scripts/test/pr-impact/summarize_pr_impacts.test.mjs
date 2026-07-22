import { describe, it, expect } from 'vitest'

import {
  parseRepository,
  parseRiskLevel,
  parsePrTitle,
  parsePrNumber,
  summarizePrImpacts,
} from '../../lib/pr-impact/summarize_pr_impacts.mjs';

/**
 * The shape a PR-impact subagent actually produces. This is the BCIN-8038 pr-1 header
 * verbatim — the file that defeated all three parsers at once. `output/` is gitignored,
 * so these fixtures are the record of the failing shapes.
 */
const BOLD_STYLE = `## BCIN-8807; create snapshots with multi selection (PR #23694)

**Repository:** mstr-kiai/web-dossier

### Summary of Change

Adds bulk snapshot creation to MicroStrategy Library so a user can select several
dossiers and create a snapshot for each in one action.

### Files / Areas Changed

- \`production/src/store/snapshot.ts\`
  - Added \`handleCreateMultiSnapshots\`.

### Functional Areas Affected

- Snapshot creation
- Notifications

### QA Regression Risk

**Rating: High**

The change is broad and touches shared prompt infrastructure.

QA focus suggestions:

1. Verify batch creation across List View and Card View.
`;

/** The table style the parsers were originally written against — must keep working. */
const TABLE_STYLE = `# PR Impact Analysis: PR #22621

| **Title** | Fix ag-grid row selection |
| **Merged At** | 2026-03-23 |

Repository: mstr-modules/react-qualification-panel

## Risk

Risk Level: Low

Small scoped change.
`;

describe('parseRepository', () => {
  it('strips markdown emphasis from the bold label form', () => {
    // The bug: /Repository:\s*([^\n]+)/i matched inside the bold markers and
    // captured "** mstr-kiai/web-dossier".
    expect(parseRepository(BOLD_STYLE)).toBe('mstr-kiai/web-dossier');
  });

  it('never returns a value containing asterisks', () => {
    expect(parseRepository(BOLD_STYLE)).not.toMatch(/\*/);
  });

  it('still reads the plain label form', () => {
    expect(parseRepository(TABLE_STYLE)).toBe('mstr-modules/react-qualification-panel');
  });

  it('reads a bold-label form written as **Repository**: value', () => {
    expect(parseRepository('**Repository**: owner/repo\n')).toBe('owner/repo');
  });

  it('falls back to owner/repo parsed from a PR URL', () => {
    expect(parseRepository('see https://github.com/owner/repo/pull/12 for detail')).toBe(
      'owner/repo',
    );
  });

  it('returns null when no repository can be determined', () => {
    expect(parseRepository('no repository here')).toBeNull();
  });
});

describe('parseRiskLevel', () => {
  it('reads a bolded Rating on the line after a heading', () => {
    // The bug: the pattern required Risk and the value on one line, so this fell
    // through to the 'MEDIUM' default and silently downgraded a HIGH-risk PR.
    expect(parseRiskLevel(BOLD_STYLE)).toBe('HIGH');
  });

  it('does not silently downgrade a High rating to Medium', () => {
    expect(parseRiskLevel(BOLD_STYLE)).not.toBe('MEDIUM');
  });

  it('reads the inline "Risk Level: X" form', () => {
    expect(parseRiskLevel(TABLE_STYLE)).toBe('LOW');
  });

  it.each([
    ['**Rating: Critical**', 'CRITICAL'],
    ['**Rating: High**', 'HIGH'],
    ['**Rating: Medium**', 'MEDIUM'],
    ['**Rating: Low**', 'LOW'],
    ['Rating: High', 'HIGH'],
    ['**Risk Rating: High**', 'HIGH'],
    ['### QA Regression Risk\n\n**Rating: Critical**', 'CRITICAL'],
    ['Regression Risk: High', 'HIGH'],
    ['Risk: Low', 'LOW'],
  ])('parses %j as %s', (input, expected) => {
    expect(parseRiskLevel(input)).toBe(expected);
  });

  it('tolerates several blank lines between the heading and the rating', () => {
    expect(parseRiskLevel('### QA Regression Risk\n\n\n\n**Rating: High**')).toBe('HIGH');
  });

  it('defaults to MEDIUM only when no rating is stated at all', () => {
    expect(parseRiskLevel('no rating anywhere in this document')).toBe('MEDIUM');
  });

  it('takes the first rating when a later section mentions another level', () => {
    const content = '**Rating: High**\n\nLater text mentioning Rating: Low incidentally.';
    expect(parseRiskLevel(content)).toBe('HIGH');
  });
});

describe('parsePrTitle', () => {
  it('reads the "## <title> (PR #<number>)" heading form', () => {
    // The bug: only a table row or a "## PR Title" section was recognized, so this
    // yielded null and produced blank Title cells in the phase-5 facts table.
    expect(parsePrTitle(BOLD_STYLE)).toBe('BCIN-8807; create snapshots with multi selection');
  });

  it('still reads the table row form', () => {
    expect(parsePrTitle(TABLE_STYLE)).toBe('Fix ag-grid row selection');
  });

  it('still reads the "## PR Title" section form', () => {
    expect(parsePrTitle('## PR Title\n**Some title here**\n')).toBe('Some title here');
  });

  it('does not include the "(PR #n)" suffix in the title', () => {
    expect(parsePrTitle(BOLD_STYLE)).not.toMatch(/PR #\d+/);
  });

  it('returns null when no title form is present', () => {
    expect(parsePrTitle('just a paragraph')).toBeNull();
  });
});

describe('parsePrNumber', () => {
  it('reads the number from the heading form', () => {
    expect(parsePrNumber(BOLD_STYLE)).toBe(23694);
  });

  it('reads the number from a PR URL', () => {
    expect(parsePrNumber('https://github.com/o/r/pull/999')).toBe(999);
  });

  it('reads the number from the "PR Impact Analysis" heading', () => {
    expect(parsePrNumber(TABLE_STYLE)).toBe(22621);
  });

  it('returns null when no number is present', () => {
    expect(parsePrNumber('no number')).toBeNull();
  });
});

describe('summarizePrImpacts', () => {
  it('produces differentiated risk levels rather than a uniform default', () => {
    const summary = summarizePrImpacts([
      { name: 'pr-1_impact.md', content: BOLD_STYLE },
      { name: 'pr-2_impact.md', content: TABLE_STYLE },
    ]);
    expect(summary.pr_count).toBe(2);
    expect(summary.top_risky_prs.map((p) => p.risk_level)).toEqual(['HIGH', 'LOW']);
  });

  it('carries clean repository and title values through to the summary', () => {
    const summary = summarizePrImpacts([{ name: 'pr-1_impact.md', content: BOLD_STYLE }]);
    const [pr] = summary.top_risky_prs;
    expect(pr.repository).toBe('mstr-kiai/web-dossier');
    expect(pr.title).toBe('BCIN-8807; create snapshots with multi selection');
    expect(pr.number).toBe(23694);
    expect(summary.repos_changed).toEqual(['mstr-kiai/web-dossier']);
  });

  it('deduplicates repos_changed across several PRs in one repository', () => {
    const summary = summarizePrImpacts([
      { name: 'pr-1_impact.md', content: BOLD_STYLE },
      { name: 'pr-2_impact.md', content: BOLD_STYLE.replace('23694', '23848') },
    ]);
    expect(summary.repos_changed).toEqual(['mstr-kiai/web-dossier']);
  });

  it('picks a summary line that is not the repository label', () => {
    const summary = summarizePrImpacts([{ name: 'pr-1_impact.md', content: BOLD_STYLE }]);
    expect(summary.top_risky_prs[0].summary).not.toMatch(/^\*?\*?Repository/);
    expect(summary.top_risky_prs[0].summary.length).toBeGreaterThan(20);
  });

  it('returns an empty summary for no files', () => {
    const summary = summarizePrImpacts([]);
    expect(summary.pr_count).toBe(0);
    expect(summary.top_risky_prs).toEqual([]);
    expect(summary.repos_changed).toEqual([]);
  });
});

describe('parseRiskLevel — heading form', () => {
  // Copied from the shape real subagents emit (see
  // output/defects-analysis/BCIN-976/context/prs/pr-8_impact.md). phase4.sh
  // gives the subagent no output template, so this variant is expected.
  const headingDoc = [
    '# PR #22668 — QA Regression Risk Analysis',
    '',
    '## 1. PR Title and Purpose',
    '',
    'Fixes a rendering glitch in the toolbar.',
    '',
    '## 3. QA Regression Risk Level',
    '',
    '**LOW**',
    '',
    '## 4. Notes',
    '',
    'Nothing further.',
  ].join('\n');

  it('reads a bare level stated under a risk heading', () => {
    expect(parseRiskLevel(headingDoc)).toBe('LOW');
  });

  it('reads a bare HIGH under a risk heading', () => {
    expect(parseRiskLevel(headingDoc.replace('**LOW**', '**HIGH**'))).toBe('HIGH');
  });

  it('reads an unemphasised bare level', () => {
    expect(parseRiskLevel(headingDoc.replace('**LOW**', 'Critical'))).toBe('CRITICAL');
  });

  it('does not read prose following a risk heading as a rating', () => {
    const prose = headingDoc.replace('**LOW**', 'Low latency improvements throughout.');
    expect(parseRiskLevel(prose)).toBe('MEDIUM');
  });

  it('prefers whichever rating appears first in the document', () => {
    const headingFirst = [
      '## QA Regression Risk Level',
      '',
      '**HIGH**',
      '',
      '## Appendix',
      '',
      'Rating: Low',
    ].join('\n');
    expect(parseRiskLevel(headingFirst)).toBe('HIGH');

    const inlineFirst = [
      'Rating: Low',
      '',
      '## QA Regression Risk Level',
      '',
      '**HIGH**',
    ].join('\n');
    expect(parseRiskLevel(inlineFirst)).toBe('LOW');
  });

  it('still returns MEDIUM when no rating is stated at all', () => {
    expect(parseRiskLevel('# PR Impact\n\nJust a description with no rating.')).toBe('MEDIUM');
  });
});
