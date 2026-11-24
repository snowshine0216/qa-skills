# DEMO-152 coverage table (fixture)

Synthetic: the module, cfg and view are left out because check-briefing reads only this table.

| From | Step | To | Covered by |
|---|---|---|---|
| Editor live, matches saved | you open the DE editor | DE editor open over matches saved | TC-01 |
| Editor live, unsaved change executed | you open the DE editor | DE editor open over unsaved change executed | TC-02 |
| Asked: save your report?, unsaved DE | you choose Save | Report closed | Not tested: the base save probes cover closing with Save |

Able to fail: none (fixture).
