// The rule results of one statechart run, from its report.md: each "## <rule> breaks" section with its path length,
// and the "Rules that hold" and "Rules not checked" lists. Pure. A missing report gives null lists.
// A list may wrap over several lines; it ends at the first line that is not just comma-separated names (a blank
// line, a heading or prose).
const BREAKS = /^## (\S+) breaks$/;
const STEPS = /(?:shortest path has|It has) (\d+) steps?:/;
const LISTS = { '## Rules that hold': 'held', '## Rules not checked': 'notChecked' };
const NAMES_LINE = /^\s*\w+(?:\s*,\s*\w+)*\s*,?\s*$/;

const names = line => line.split(',').map(name => name.trim()).filter(Boolean);

function listAt(lines, start) {
  const rest = lines.slice(start);
  const end = rest.findIndex(line => !NAMES_LINE.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).flatMap(names);
}

function breakAt(lines, i) {
  const name = BREAKS.exec(lines[i].trim())?.[1];
  if (!name) return [];
  const steps = STEPS.exec(lines[i + 1] ?? '');
  return [{ name, steps: steps ? Number(steps[1]) : null }];
}

export function parseReport(text) {
  if (text === null || text === undefined) return { breaks: null, held: null, notChecked: null };
  const lines = text.split('\n');
  const breaks = lines.flatMap((_, i) => breakAt(lines, i));
  const lists = lines.reduce((acc, line, i) => {
    const key = LISTS[line.trim()];
    return key ? { ...acc, [key]: listAt(lines, i + 1) } : acc;
  }, { held: [], notChecked: [] });
  return { breaks, ...lists };
}
