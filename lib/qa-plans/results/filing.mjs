// The "- Filing:" bullet of a reader issue: why a product issue has no "- Jira:" ticket.
// Shared by validate-run and the harness-scorecard reader, so the export shape is a contract.
const FORMS = [
  ['false-alarm', /^not filed:\s*false alarm\b(.*)$/i],
  ['by-design', /^not filed:\s*by design\b(.*)$/i],
  ['owner-decides', /^owner decides\b(.*)$/i],
  ['open', /^open\b(.*)$/i],
];

export const JIRA_LINE = '"- Jira: [KEY](https://strategyagile.atlassian.net/browse/KEY)"';
export const SETTLED_LINES = '"- Filing: not filed: false alarm (<why>)", "- Filing: not filed: by design (<source>)" or "- Filing: owner decides (<what is missing>)"';

function reasonText(rest) {
  const trimmed = rest.trim();
  const bracketed = /^\((.*)\)$/.exec(trimmed);
  return bracketed ? bracketed[1].trim() : trimmed;
}

// value: the text after "- Filing:". Returns { state, text }, { state: null, text } when unknown,
// or null when there is no value.
export function parseFiling(value) {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;
  for (const [state, pattern] of FORMS) {
    const match = pattern.exec(trimmed);
    if (match) return { state, text: reasonText(match[1]) };
  }
  return { state: null, text: value };
}

export function filingFormatProblem(value) {
  return `filing-format: "- Filing: ${value.trim()}" is not a filing decision; write ${SETTLED_LINES}, or "- Filing: open (<next step>)" while the run is running`;
}

export const FILING_BOTH = 'filing-both: the issue has both "- Jira:" and "- Filing:"; keep "- Jira:" when the defect is filed or recurs that ticket and delete "- Filing:", otherwise delete "- Jira:"';
