export function parseTestObjects(text = '') {
  return text.split('\n').filter(line => /^\|/.test(line)).slice(2).map(line => {
    const [object, kind, status, where, usedBy] = line.trim().slice(1, -1).split('|').map(cell => cell.trim());
    return { object: object.replace(/^`(.*)`$/, '$1'), kind, status, where, usedBy };
  });
}
