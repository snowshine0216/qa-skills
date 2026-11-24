// The rule results of one statechart run, from its report.md: each "## <rule> breaks" section with its path length,
// and the "Rules that hold" and "Rules not checked" lists. Pure. A missing report gives null lists.
const BREAKS = /^## (\S+) breaks$/;
const STEPS = /(?:shortest path has|It has) (\d+) steps?:/;
const LISTS = { '## Rules that hold': 'held', '## Rules not checked': 'notChecked' };

const names = line => (line ?? '').split(',').map(name => name.trim()).filter(Boolean);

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
    return key ? { ...acc, [key]: names(lines[i + 1]) } : acc;
  }, { held: [], notChecked: [] });
  return { breaks, ...lists };
}
