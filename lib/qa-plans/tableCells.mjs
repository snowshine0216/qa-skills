export function tableCells(line, options = {}) {
  const leading = options.leadingBorder ?? true;
  const trailing = options.trailingBorder ?? true;
  const start = leading ? line.trim().replace(/^\|/, '') : line.trim();
  const value = trailing ? start.replace(/(?<!\\)\|$/, '') : start;
  const state = [...value].reduce(({ parts, cell, escaped }, character) => {
    if (escaped) return { parts, cell: cell + (character === '|' ? '|' : `\\${character}`), escaped: false };
    if (character === '\\') return { parts, cell, escaped: true };
    if (character === '|') return { parts: [...parts, cell.trim()], cell: '', escaped: false };
    return { parts, cell: cell + character, escaped: false };
  }, { parts: [], cell: '', escaped: false });
  return [...state.parts, `${state.cell}${state.escaped ? '\\' : ''}`.trim()];
}


export function plainCell(value) {
  return value.replace(/`([^`]+)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1').replace(/^\*([^*]+)\*$/, '$1').trim();
}
