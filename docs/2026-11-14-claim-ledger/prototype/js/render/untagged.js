// Automation review → Defect filing: the owner's to-do list of AI defects whose ticket names no TC.
import { esc } from '../format.js';
import { chip } from './primitives.js';

const tcCell = (r) => (r.tcNotFound ? chip(`TC not found: ${r.tcNotFound}`, 'pending') : chip('No TC named', 'block'));

const untaggedRow = (r) => `<tr>
    <th scope="row" class="mono">${esc(r.key)}</th>
    <td class="mono">${esc(r.created)}</td>
    <td>${esc(r.status)}${r.resolution ? ` <span class="note">· ${esc(r.resolution)}</span>` : ''}</td>
    <td>${tcCell(r)}</td>
  </tr>`;

export const untaggedTable = (rows) => `
  <div class="untagged">
    <h3 id="h-untagged">AI defects with no TC in the ticket <span class="muted">(${rows.length})</span></h3>
    <p class="note">Write the TC id (e.g. <span class="mono">BCIN-9416_12</span> or <span class="mono">TC85100_3</span>) in the ticket's summary or description; the next collect links it. Only the TC ids are read from the ticket, never its text.</p>
    <div class="table-scroll"><table class="untagged-table" aria-labelledby="h-untagged">
      <thead><tr><th scope="col">Defect</th><th scope="col">Created</th><th scope="col">Status</th><th scope="col">TC link</th></tr></thead>
      <tbody>${rows.map(untaggedRow).join('')}</tbody>
    </table></div>
  </div>`;
