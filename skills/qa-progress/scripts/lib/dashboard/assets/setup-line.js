'use strict'
{
// D3 (owner, accepted 2026-11-04): an area with no installed source is one line, "Not set up · <action>".
const { escape } = globalThis.qaReviewRenderer
const step = (setup, id) => (Array.isArray(setup) ? setup : []).find(entry => entry?.id === id) ?? null
const line = (entry, name) =>
  `<p class="not-set-up" data-setup="${escape(entry.id)}"><b>${escape(name)}</b> · Not set up · ${escape(entry.action)}</p>`
globalThis.qaSetupLine = { step, line }
}
