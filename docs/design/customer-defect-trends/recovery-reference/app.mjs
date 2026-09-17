const nodeLabels = [
  'Customer issue',
  'Introducing change',
  'Affected artifact',
  'Applicable tests',
  'Investigation',
  'Learning action',
];

const cases = [
  { id: 'BCIN-6936', source: 'Feature BCIN-9122 · release 25.11', laterEvidence: 'Later evidence: August 2026 Library 26.09 browser runs, 39 campaigns / 45 units / 46 checks. Not historical 25.11 coverage; applicability pending.' },
  { id: 'BCIN-6968', source: 'Feature BCIN-9122 · release 25.11', laterEvidence: 'Later evidence: August 2026 Library 26.09 browser runs, 39 campaigns / 45 units / 46 checks. Not historical 25.11 coverage; applicability pending.' },
  { id: 'BCDA-9507', source: 'defect DE332316 · release 25.08', prLink: 'https://github.com/mstr-kiai/web-dossier/pull/20507' },
];

const nodeValue = (label, record) => ({
  'Customer issue': record.id,
  'Introducing change': record.source,
  'Affected artifact': 'Not established',
  'Applicable tests': 'Historical execution not established',
  Investigation: 'CDA proof not established',
  'Learning action': 'PROPOSED: browser compatibility + pre/post reproduction',
})[label];

const renderNode = (label, index, record) => `
  <article class="chain-step ${index > 1 ? 'missing' : ''}">
    <span>0${index + 1}</span>
    <div><p>${label}</p><b>${nodeValue(label, record)}</b>${label === 'Introducing change' && record.prLink ? `<a href="${record.prLink}">Source PR #20507</a>` : ''}${label === 'Applicable tests' && record.laterEvidence ? `<small>${record.laterEvidence}</small>` : ''}</div>
  </article>`;

const renderDrawer = (record, detail) => detail === record.id ? `
  <aside class="drawer"><button class="close" data-close aria-label="Close case detail">×</button><p class="eyebrow">CASE DETAIL</p><h2>${record.id}</h2><p>Case linkage is evidence navigation, not CDA proof.</p><dl><dt>Recorded introducer</dt><dd>${record.source}</dd><dt>Evidence status</dt><dd>Accepted source link</dd><dt>Artifact / testing</dt><dd>Not established</dd><dt>Next investigation</dt><dd>PROPOSED: inspect applicability and reproduce pre/post change</dd></dl>${record.prLink ? `<a href="${record.prLink}">Recorded Source PR #20507</a>` : ''}</aside>` : '';

const updateUrl = (changes) => {
  const url = new URL(location.href);
  Object.entries(changes).forEach(([key, value]) => value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
  history.pushState({}, '', url);
  render(url.searchParams.get('case'), url.searchParams.get('detail'));
};

const selectCase = (id) => {
  updateUrl({ case: id, detail: '' });
};

const render = (selected = cases[0].id, detail = '') => {
  const record = cases.find(({ id }) => id === selected) ?? cases[0];
  document.querySelector('#app').innerHTML = `
    <header><div><p class="eyebrow">QUALITY INTELLIGENCE / READ-ONLY</p><h1>Customer Defect Trends</h1></div><span>Restored C · frozen reference</span></header>
    <div class="banner">Sanitized design derivative · no production data · no writes</div>
    <section class="intro"><p class="kicker">C / Investigation workspace</p><p>Report-build <strong>25.12</strong> is distinct from source release, delivery and proven introduction.</p></section>
    <div class="c-layout">
      <aside class="case-queue"><p class="eyebrow">CASE QUEUE</p><h2>Evidence to learn from</h2>${cases.map(({ id, source }) => `<button class="queue-case ${id === record.id ? 'selected' : ''}" data-case="${id}"><b>${id}</b><span>${source}</span></button>`).join('')}<p class="note">Source change link recorded. Artifact deployment and historical test execution remain unknown.</p></aside>
      <section class="chain"><p class="eyebrow">CAUSAL INVESTIGATION / ${record.id}</p><h2>Follow the evidence; stop at its boundary.</h2>${nodeLabels.map((label, index) => renderNode(label, index, record)).join('')}<button class="detail-button" data-detail="${record.id}">Open case detail</button></section>
      <aside class="workspace-right"><div class="proof"><p class="eyebrow">EVIDENCE READINESS</p><b>2 / 6 evidence nodes have recorded source evidence</b><progress max="6" value="2"></progress><p>It is not a causal-completion percentage. Accepted linkage is not CDA proof.</p></div><div class="learning"><p class="eyebrow">PROPOSED LEARNING</p><b>Verify the browser compatibility scenario and reproduce pre/post change.</b><span>PROPOSED · not approved · not implemented</span></div></aside>
    </div>${renderDrawer(record, detail)}`;
  document.querySelectorAll('[data-case]').forEach((button) => button.addEventListener('click', () => selectCase(button.dataset.case)));
  document.querySelector('[data-detail]')?.addEventListener('click', () => updateUrl({ detail: record.id }));
  document.querySelector('[data-close]')?.addEventListener('click', () => updateUrl({ detail: '' }));
};

const renderUrl = () => {
  const url = new URL(location.href);
  render(url.searchParams.get('case'), url.searchParams.get('detail'));
};

renderUrl();
window.addEventListener('popstate', renderUrl);
