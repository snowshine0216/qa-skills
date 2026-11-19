**Purpose:** Commit oracles for report saves that hold across builds and application settings — File > Save with or without the User Comments dialog, and the Save As "Save in" default that differs by build. Dialog mechanics live in [./save-and-save-as.md](./save-and-save-as.md) and [./save-as-folder-targeting.md](./save-as-folder-targeting.md).
**Related:** [./save-and-save-as.md](./save-and-save-as.md), [./save-as-folder-targeting.md](./save-as-folder-targeting.md), [./README.md](./README.md), [../report-editor.md](../report-editor.md), [../../../interaction-skills/dialogs.md](../../../interaction-skills/dialogs.md)

## File > Save may commit in one click: judge the save by `POST …/instances/save` 201, and click `.okBtn` only if User Comments appears

The two-click recipe (commit the User Comments dialog via `.mstrmojo-Button.okBtn`) holds only where that dialog appears. The dialog is gated by the application User Comments setting (default OFF; see [./save-and-save-as.md](./save-and-save-as.md)), and on Library 11.6.1200.00452 (About 11.6.1200.01129) File > Save committed directly with no dialog for several accounts and custom apps. Neither the dialog nor its absence is a defect signal. The save request is the oracle on every build.

```bash
playwright-cli network --clear
# open File and click Save in ONE bash call (the File menu closes between calls)
playwright-cli click 'div.menu-item-name:text-is("File")'; playwright-cli click '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]'; sleep 3
# commit User Comments only if it is up (an mstrmojo widget: querySelectorAll('button') never finds it)
n=$(playwright-cli --raw eval '() => document.querySelectorAll(".mstrmojo-Button.okBtn").length' | tail -1)
[ "$n" != "0" ] && playwright-cli click '.mstrmojo-Button.okBtn'
# ORACLE: must show POST …/instances/save => 201; an empty log means nothing was saved
playwright-cli network --filter 'instances/save'
```

## Save As "Save in" default differs by build: retarget and assert it before every commit

On 11.6.0800-era builds "Save in" is session-sticky ([./save-as-folder-targeting.md](./save-as-folder-targeting.md)). On Library 11.6.1200.00452 it was not remembered: every Save As opened on the source report's folder, so a copy meant for My Reports lands beside the source unless it is retargeted each time. Folder labels such as "My Reports" contain U+00A0, so normalize before comparing.

```js
// visible Save-in leaves, NBSP-normalized; assert immediately before .okButton
const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const tt = document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')]
  .filter(e => !e.children.length && e.textContent.trim() && vis(e))
  .map(e => e.textContent.replace(/ /g, ' ').trim());
// => ['Save in:', 'My Reports']; an exact-text match without the replace misses 'My Reports'
```

Evidence: BCIN-6386 run `output/qa-test-run/BCIN-6386/runs/20261117-1439` (tec-l-1183620, Library 11.6.1200.00452 / About 11.6.1200.01129, Chrome headless): `audit/cases/TC-21.md` (File > Save, no User Comments dialog, `POST /api/model/reports/<id>/instances/save => 201`; also seen in TC-14 and by three lanes); `audit/cases/TC-28.md` (Save As opened on the source folder `BCIN-6386`, retargeted to My Reports); `test-results.md` § Notes for next time.
