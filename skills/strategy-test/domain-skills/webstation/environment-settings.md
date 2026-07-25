**Purpose:** Durable notes for environment settings on webstation.
**Related:** [./README.md](./README.md)

## The Library 'allow user comments' application setting (allowUserComments) lives in Workstation left-nav 'Environment Settings' -> 'Library' category (hash #/settings?tab=sfModule3) -> 'Comments' section -> 'Enable Comments' checkbox. It is an Ant Design checkbox rendered INSIDE the Workstation SPA iframe, so it must be queried via iframe.contentDocument, not the top document. State is read from the wrapper class 'ant-checkbox-wrapper-checked' or input.checked; reads immediately after input.click() are STALE (React batches), so re-read a beat later in a separate eval. Changes persist only when the section Save button is clicked -- navigating away discards, with no unsaved-changes prompt when net state is unchanged. On this build the setting DEFAULTS to ON (checked).

```text
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/workstation/#/settings?tab=sfModule3"
# read Enable Comments state (inside the workstation iframe):
playwright-cli --raw eval '() => { let r=null; document.querySelectorAll("iframe").forEach(f=>{try{const d=f.contentDocument; const n=[...d.querySelectorAll("*")].find(e=>e.children.length===0 && e.textContent.trim()==="Enable Comments"); if(n){const w=n.closest(".ant-checkbox-wrapper"); r={checked:w.querySelector("input").checked, wrapChecked:/wrapper-checked/.test(w.className)};}}catch(e){}}); return r; }'
# toggle: click the input; NOTE post-click read is stale, re-read separately. Persist only via the section Save button.
```

Evidence: an earlier run unit CFG_CommentsOn on tec-l-1265449 (Strategy One Jul 2026)
## The iServer public setting RequireUserComments (setting id 194) has NO browser-reachable control on this build. Workstation Environment Settings -> Library category (#/settings?tab=sfModule3) Collaboration Panel Features > Comments exposes ONLY 'Enable Comments' (allowUserComments) and 'Enable Discussions' checkboxes -- there is no adjacent 'required comments' / 'comments are mandatory' toggle even with Enable Comments ON. The iServer public-setting tabs where 194 would live -- Governing Settings (tab=governingServerSettings), Security Settings (tab=securitySettings), and All Settings (tab=allServerSettings, the numeric-searchable list) -- all render a 'Privileges are required to access settings ... contact your administrator' wall for a normal admin-role user, so setting 194 cannot be searched or toggled from the browser.

```text
playwright-cli goto ".../apps/workstation/#/settings?tab=allServerSettings"
# iframe id 'properties-settings:allServerSettings' body = 'Privileges are required to access settings in All Settings.'
# Library-tab Comments checkboxes (iframe 'properties-settings:sfModule3'): only 'Enable Comments' + 'Enable Discussions'
```

Evidence: CFG_RequiredMode on tec-l-1265449 (Strategy One Jul 2026), user aexpm
