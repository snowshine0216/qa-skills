// Which files in a model folder make up the feature module. Pure: takes [{ name, text? }] (text for .tla).

const EXTENDS_BASE = /^\s*EXTENDS\b[^\n]*\bReportWorkingInstance\b/m;

export function modelFiles(files) {
  const names = new Set(files.map(f => f.name));
  const specs = files.filter(f => f.name.endsWith('.tla') && EXTENDS_BASE.test(f.text ?? '')).map(f => f.name);
  if (specs.length === 0) throw new Error('no .tla module that EXTENDS ReportWorkingInstance');
  if (specs.length > 1) throw new Error(`more than one module extends ReportWorkingInstance: ${specs.join(', ')}`);
  const cfg = specs[0].replace(/\.tla$/, '.cfg');
  if (!names.has(cfg)) throw new Error(`${cfg} is missing`);
  const views = files.map(f => f.name).filter(name => /^view.+\.ts$/.test(name) && name !== 'view.ts');
  if (views.length !== 1) throw new Error(views.length ? `more than one feature view: ${views.join(', ')}` : 'no feature view (view-*.ts)');
  return { spec: specs[0], cfg, view: views[0] };
}
