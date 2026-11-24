// Pure: the constants a TLA+ module declares, as written signatures with spaces removed ("SaveStep(_,_)").

const KEYWORD = /^(CONSTANTS?|VARIABLES?|ASSUME|EXTENDS|LOCAL|INSTANCE|THEOREM|RECURSIVE)\b/;

const dropComments = tla => tla.replace(/\(\*[\s\S]*?\*\)/g, ' ').replace(/\\\*[^\n]*/g, '');

// The text of each CONSTANT(S) section: from the keyword to the next definition, keyword or module end.
function constantSections(lines) {
  const sections = [];
  let current = null;
  for (const line of lines) {
    const ends = /==/.test(line) || /^={4,}/.test(line.trim()) || KEYWORD.test(line.trim());
    if (current !== null && ends) {
      sections.push(current);
      current = null;
    }
    const head = /^\s*CONSTANTS?\b(.*)$/.exec(line);
    if (head) current = head[1];
    else if (current !== null) current += ` ${line}`;
  }
  return current === null ? sections : [...sections, current];
}

// Split on commas outside parentheses.
const declarations = section => section.replace(/\s+/g, '').split(/,(?![^(]*\))/).filter(Boolean);

export const declaredConstants = tla => constantSections(dropComments(tla).split('\n')).flatMap(declarations);
