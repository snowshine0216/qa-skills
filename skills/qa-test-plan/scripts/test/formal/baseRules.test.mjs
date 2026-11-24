// The base rules: the INVARIANTs of the surface's base cfg.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cfgInvariants } from '../../lib/formal/baseRules.mjs';

const baseCfg = readFileSync(new URL('../../../references/models/report-editor/ReportWorkingInstance.cfg', import.meta.url), 'utf8');

describe('cfgInvariants', () => {
  it('lists the report-editor base rules', () => {
    expect(cfgInvariants(baseCfg)).toEqual(['TypeOK', 'INV_LIVE', 'INV_NOLOSS', 'INV_ASK', 'INV_CONSUME']);
  });

  it('reads INVARIANTS lists over several lines and skips comments', () => {
    const cfg = 'SPECIFICATION Spec\n\\* INVARIANT Hidden\nINVARIANTS A B\n  C\nCONSTANT X = 1\nINVARIANT D (* note *)\nPROPERTY P\n';
    expect(cfgInvariants(cfg)).toEqual(['A', 'B', 'C', 'D']);
  });
});
