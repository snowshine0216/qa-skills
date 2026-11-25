// The reading order of a model's state labels in the coverage heatmap (SPEC formal-integration S3). Pure.
// The report-editor views name states "Report closed", "Consumption, ...", "Editor live, ...", "Editor paused, ..."
// and "Asked: ..."; a label that says nothing is unsaved is clean. Any other label sorts last.
const GROUPS = [
  [/^Report closed/i, () => 0],
  [/^Consumption/i, () => 1],
  [/^Editor live/i, (clean) => (clean ? 2 : 3)],
  [/^Editor paused/i, (clean) => (clean ? 4 : 5)],
  [/^Asked/i, () => 6],
]
const OTHER = 7

export const stateRank = (label) => {
  const text = String(label ?? '')
  const group = GROUPS.find(([re]) => re.test(text))
  return group ? group[1](!/unsaved/i.test(text)) : OTHER
}

export const compareStates = (a, b) => stateRank(a) - stateRank(b) || String(a).localeCompare(String(b))
