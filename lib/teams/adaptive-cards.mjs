export const TextColor = {
  Default: 'Default',
  Accent: 'Accent',
  Good: 'Good',
  Warning: 'Warning',
  Attention: 'Attention',
  Light: 'Light',
  Dark: 'Dark',
}

// Immutable fluent builder — each method returns a new builder via spread
function makeTextBlock(state) {
  return {
    bold: () => makeTextBlock({ ...state, weight: 'Bolder' }),
    accent: () => makeTextBlock({ ...state, color: TextColor.Accent }),
    warning: () => makeTextBlock({ ...state, color: TextColor.Warning }),
    good: () => makeTextBlock({ ...state, color: TextColor.Good }),
    attention: () => makeTextBlock({ ...state, color: TextColor.Attention }),
    subtle: () => makeTextBlock({ ...state, isSubtle: true }),
    small: () => makeTextBlock({ ...state, size: 'Small' }),
    large: () => makeTextBlock({ ...state, size: 'ExtraLarge' }),
    build: () => ({ type: 'TextBlock', wrap: true, ...state }),
  }
}

export function textBlock(text) {
  return makeTextBlock({ text })
}

function makeColumn(state) {
  return {
    width: (val) => makeColumn({ ...state, width: val }),
    autoWidth: () => makeColumn({ ...state, width: 'auto' }),
    addItem: (item) => makeColumn({ ...state, items: [...(state.items ?? []), item] }),
    build: () => ({ type: 'Column', ...state, items: state.items ?? [] }),
  }
}

export function column() {
  return makeColumn({})
}

function makeColumnSet(state) {
  return {
    addColumn: (col) => makeColumnSet({ ...state, columns: [...(state.columns ?? []), col] }),
    build: () => ({ type: 'ColumnSet', ...state, columns: state.columns ?? [] }),
  }
}

export function columnSet() {
  return makeColumnSet({})
}

function makeContainer(state) {
  return {
    addItem: (item) => makeContainer({ ...state, items: [...(state.items ?? []), item] }),
    build: () => ({ type: 'Container', ...state, items: state.items ?? [] }),
  }
}

export function container() {
  return makeContainer({})
}

function makeFactSet(state) {
  return {
    add: (title, value) => makeFactSet({ ...state, facts: [...(state.facts ?? []), { title, value }] }),
    build: () => ({ type: 'FactSet', facts: state.facts ?? [] }),
  }
}

export function factSet() {
  return makeFactSet({})
}

function makeActionOpenUrl(state) {
  return {
    build: () => ({ type: 'Action.OpenUrl', ...state }),
  }
}

export function actionOpenUrl(title, url) {
  return makeActionOpenUrl({ title, url })
}
