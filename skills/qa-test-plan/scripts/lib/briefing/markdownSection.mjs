// Pure: the lines under a level-2 heading, up to the next level-2 heading; null when the heading is absent.
export function sectionLines(text, heading) {
  const lines = text.split('\n');
  const start = lines.findIndex(line => line.trim() === heading || line.startsWith(`${heading} `));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => /^## /.test(line));
  return end < 0 ? rest : rest.slice(0, end);
}
