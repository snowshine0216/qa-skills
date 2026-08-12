Evidence-Status: available

# GitHub Diff: BCED-5432

## Keys Searched

| key | relation | searched | matches | source |
|----|--------|--------|-------|-------|
| ACIT-6780 | child | yes | 3 | dispatch_key_set |
| BCDS-3686 | child | yes | 0 | dispatch_key_set |
| BCED-5432 | child | yes | 0 | dispatch_key_set |
| BCED-5883 | child | yes | 0 | dispatch_key_set |
| BCED-5884 | child | yes | 0 | dispatch_key_set |
| BCED-6156 | child | yes | 0 | dispatch_key_set |
| BCED-6194 | child | yes | 10 | dispatch_key_set |
| BCIN-8042 | child | yes | 0 | dispatch_key_set |
| BCIN-8774 | child | yes | 1 | dispatch_key_set |
| BCSM-6848 | child | yes | 0 | dispatch_key_set |
| HI-5807 | child | yes | 0 | dispatch_key_set |

## PR-11067

- Repository: mstr-kiai/admin-rest
- URL: https://github.com/mstr-kiai/admin-rest/pull/11067
- State: merged
- Title: ACIT-6780; rgu; add userComment field to multiple DTOs and update related services

### Description

# Description

> Include details about what and how is being changed by this PR
>
> Tag all people which should look into this PR changes

\_\_\_

## Related Items

> **Rally Items** should be in a format of `[<Rally_ID>](https://rally1.rallydev.com/#/689622123619d/search/?keywords=<Rally_ID>)` (_replace both Rally_ID instances_).
>
> Include links to related items, such as **Rally User Stories**, **Jira tickets**, other PRs, **Feature/Item Documentation**, etc.
>
> If needed, describe additional actions required before or after merging this PR.

- \_\_\_

## Type of Change

> Select all that apply

- [ ] New API endpoint(s) introduced
  - [ ] `v2` or higher version of an existing API created
  - [ ] Fully new functionalities introduced
- [ ] Existing API endpoint(s) changed
  - [ ] Request Payload / Headers changed (**breaking change introduced**)
  - [ ] Response Payload / Headers changed (**breaking change introduced**)
  - [ ] Non-breaking changes (_new optional fields only, extended existing fields, etc._)
  - [ ] Changes to REST API due to I-Server API changes
- [ ] Config or Setup Changes
- [ ] Enumerations and/or Constants changes
- [ ] Other (specifically: \_\_\_)

## PR Checklist

> Please go through all of the points below and check **all of them** even if no action was required,
> to confirm consideration for them during development.

- [ ] PR title includes Rally / Jira Item ID
- [ ] Either PR title or description contains edited API endpoint(s) path
- [ ] Any refactoring done kept to the [Guidance](https://microstrategy.atlassian.net/wiki/spaces/TECCTC/pages/2874149542/Code+Logic+Refactoring+Process)
- [ ] Any new API endpoint(s) unit-tested and required coverage met
- [ ] Any edited API endpoint(s) unit tests updated and required coverage met
- [ ] README and SWAGGER documentation updated to contain applied changes and will describe how to use new functionalities
- [ ] All actionable SQ issues have been resolved or marked as false positives
- [ ] Considered whether this PR changes introduce risk to REST dependents (like [biweb](https://github.com/mstr-kiai/biweb), [mstrio-py](https://github.com/mstr-kiai/mstrio-py), etc.)
  - [ ] Contacted relevant parties and tagged them as reviewers (_ex. taken PoC from other repos' READMEs_)

## Testing

> Check all relevant items to fully describe what was done and what is still required regarding testing

- [ ] All Unit Tests pass locally
- [ ] Tested manually
  - [ ] In POSTMAN
  - [ ] In Swagger
- [ ] Requires Manual testing after merge (_tag the tester_)
- [ ] Other (specifically: \_\_\_)


### Commits

- 98d0aa0539b1e7de683e438dd757e9b1759b298b ACIT-6780; rgu; add userComment field to multiple DTOs and update rel…
…ated services

## PR-9743

- Repository: mstr-kiai/mojojs
- URL: https://github.com/mstr-kiai/mojojs/pull/9743
- State: merged
- Title: BCED-6194; support user comments for save/saveAs workflow

### Description

# Description
support user comments for save/saveAs workflow

## Root cause of the issue
Please explain what causes the issue

## Solution discussion
Please summarize what the code change is. If there're alternative ways to address the issue, please provide the reasoning why we picked current approach. And please list any dependencies if there's any.

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update


# What is the impact?

Please consider the product that could be affected.

- [ ] Web platform
- [ ] Dossier Library 
- [ ] Workstation

Please consider external components that could be affected
- [ ] Export Engine
- [ ] RWD


# Checklist:

- [ ] My code follows guidelines and passes the linter check
- [ ] I have commented my code, particularly in hard-to-understand areas
- [ ] I have made corresponding changes to the documentation
- [ ] I have added tests that prove my fix is effective or that my feature works
- [ ] New and existing unit tests pass locally with my changes
- [ ] Any dependent changes have been merged
- [ ] If new strings have been added, updateStrings.bat has been run
- [ ] SR-Gateway specific: confirmed no security risks (listed in [security checklist](https://github.microstrategy.com/Kiai/MojoJS/wiki/Gateway-Security-Check-List)) introduced

# Cross Browser Testing Checklist:
- [ ] Chrome
- [ ] Firefox
- [ ] Safari
- [ ] Edge
- [ ] IE 11
- [ ] Mac Workstation (UIWebView)
- [ ] Windows Workstation (Chromium WebView)
- [ ] IOS Safari
- [ ] IOS Chrome
- [ ] Android Safari
- [ ] Android Firefox

# If this is a HotFix/Patch Branch PR 
<!--
The following is the comment template to include the key information about the change and its inclusion to the build.
-->
The PR is to merge code change of DE-XYZ (tracked by PR #98765) from source_branch to 11.3.x Update branch.

- [ ] I have run the sanity test of my changes in the new branch

- [ ] **File changed**
 

- [ ] **Project to compile**
MojoJS
- [ ] **Files to deliver** 



### Commits

- 7c5c0dfc1e89dfa7e3ac420d1fd9cd619b4eae80 support user comments for save/saveAs workflow
- 81b46b2de6832d4d32cd32a7eb100dd2d07be0d4 fix UT_SaveAsEditor
- 5a0a3a6dd9e149bf6661c850225d39e268f15561 Merge branch 'm2021' of https://github.com/mstr-kiai/mojojs into zden…
…g_changejournal
- 6137a69ab86fb5849d6c6da45afd91702d9347b9 Update i18n strings for user comments dialog

## PR-9771

- Repository: mstr-kiai/mojojs
- URL: https://github.com/mstr-kiai/mojojs/pull/9771
- State: merged
- Title: BCED-6194; refactor UserCommentDialog

### Description

# Description

refactor UserCommentDialog

## Root cause of the issue
Please explain what causes the issue

## Solution discussion
Please summarize what the code change is. If there're alternative ways to address the issue, please provide the reasoning why we picked current approach. And please list any dependencies if there's any.

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update


# What is the impact?

Please consider the product that could be affected.

- [ ] Web platform
- [ ] Dossier Library 
- [ ] Workstation

Please consider external components that could be affected
- [ ] Export Engine
- [ ] RWD


# Checklist:

- [ ] My code follows guidelines and passes the linter check
- [ ] I have commented my code, particularly in hard-to-understand areas
- [ ] I have made corresponding changes to the documentation
- [ ] I have added tests that prove my fix is effective or that my feature works
- [ ] New and existing unit tests pass locally with my changes
- [ ] Any dependent changes have been merged
- [ ] If new strings have been added, updateStrings.bat has been run
- [ ] SR-Gateway specific: confirmed no security risks (listed in [security checklist](https://github.microstrategy.com/Kiai/MojoJS/wiki/Gateway-Security-Check-List)) introduced

# Cross Browser Testing Checklist:
- [ ] Chrome
- [ ] Firefox
- [ ] Safari
- [ ] Edge
- [ ] IE 11
- [ ] Mac Workstation (UIWebView)
- [ ] Windows Workstation (Chromium WebView)
- [ ] IOS Safari
- [ ] IOS Chrome
- [ ] Android Safari
- [ ] Android Firefox

# If this is a HotFix/Patch Branch PR 
<!--
The following is the comment template to include the key information about the change and its inclusion to the build.
-->
The PR is to merge code change of DE-XYZ (tracked by PR #98765) from source_branch to 11.3.x Update branch.

- [ ] I have run the sanity test of my changes in the new branch

- [ ] **File changed**
 

- [ ] **Project to compile**
MojoJS
- [ ] **Files to deliver** 



### Commits

- 769ce51fdf95a7286192a8290fdbe3d4c7df3c5a refactor UserCommentDialog
- 38d6e7d35861284e91c9785dbf4a5aac162f765c add icon-pnl-close css class to UserCommentDialog's close button
- b43fb54cdf1b18ca05b2131d875b531e59169e46 support required user comment in UserCommentDialog
- 785c8b89fa86031886b74fef25c5a1802cb785a5 Merge branch 'm2021' of https://github.com/mstr-kiai/mojojs into zden…
…g_usercommentnew

## PR-9799

- Repository: mstr-kiai/mojojs
- URL: https://github.com/mstr-kiai/mojojs/pull/9799
- State: merged
- Title: BCED-6194; add requireUserComment css class to UserCommentDialog

### Description

# Description
add requireUserComment css class to UserCommentDialog
Update "Save" button state

## Root cause of the issue
Please explain what causes the issue

## Solution discussion
Please summarize what the code change is. If there're alternative ways to address the issue, please provide the reasoning why we picked current approach. And please list any dependencies if there's any.

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] This change requires a documentation update


# What is the impact?

Please consider the product that could be affected.

- [ ] Web platform
- [ ] Dossier Library 
- [ ] Workstation

Please consider external components that could be affected
- [ ] Export Engine
- [ ] RWD


# Checklist:

- [ ] My code follows guidelines and passes the linter check
- [ ] I have commented my code, particularly in hard-to-understand areas
- [ ] I have made corresponding changes to the documentation
- [ ] I have added tests that prove my fix is effective or that my feature works
- [ ] New and existing unit tests pass locally with my changes
- [ ] Any dependent changes have been merged
- [ ] If new strings have been added, updateStrings.bat has been run
- [ ] SR-Gateway specific: confirmed no security risks (listed in [security checklist](https://github.microstrategy.com/Kiai/MojoJS/wiki/Gateway-Security-Check-List)) introduced

# Cross Browser Testing Checklist:
- [ ] Chrome
- [ ] Firefox
- [ ] Safari
- [ ] Edge
- [ ] IE 11
- [ ] Mac Workstation (UIWebView)
- [ ] Windows Workstation (Chromium WebView)
- [ ] IOS Safari
- [ ] IOS Chrome
- [ ] Android Safari
- [ ] Android Firefox

# If this is a HotFix/Patch Branch PR 
<!--
The following is the comment template to include the key information about the change and its inclusion to the build.
-->
The PR is to merge code change of DE-XYZ (tracked by PR #98765) from source_branch to 11.3.x Update branch.

- [ ] I have run the sanity test of my changes in the new branch

- [ ] **File changed**
 

- [ ] **Project to compile**
MojoJS
- [ ] **Files to deliver** 



### Commits

- 5733f85bd340c7fef713cada6810b3c119623942 add requireUserComment css class to UserCommentDialog
- ef9e4d05f07d01d9068f75f4d2b31d9a423abf34 refactor user comment dialog to use values from mstrApp

## PR-16148

- Repository: mstr-kiai/productstrings
- URL: https://github.com/mstr-kiai/productstrings/pull/16148
- State: merged
- Title: BCED-6194; Add string for user comments dialog

### Description

Add string for user comments dialog

### Commits

- eb0a7c20c73f0b2d6cdd5c2dac0379242abbd992 BCED-6194; Add string for user comments dialog
- 6e573df7406ef14ba1f7079f1897e72de7d55eeb Import legacy DBs translations

## PR-16180

- Repository: mstr-kiai/productstrings
- URL: https://github.com/mstr-kiai/productstrings/pull/16180
- State: merged
- Title: BCED-6194; Add string for user comments dialog

### Description

Add string for user comments dialog

### Commits

- fd40de6508da0595a9f8855010d8a4adf059d813 BCED-6194; Add string for user comments dialog
- b05112023aba59aa0c9b98fc1208f39a539340f9 Import legacy DBs translations

## PR-23728

- Repository: mstr-kiai/web-dossier
- URL: https://github.com/mstr-kiai/web-dossier/pull/23728
- State: merged
- Title: BCED-6194; support user comments for report save/saveas workflow

### Description

## JIRA [JIRA ID](https://strategyagile.atlassian.net/browse/)

## Description
[support user comments for report save/saveas workflow](https://github.com/mstr-kiai/web-dossier/commit/3d99f4ae9e94c0eba7bf0871a72486133567eac2)

### Risk introduced by the fix

- [ ] Low
- [ ] Medium
- [ ] High

### Self Test &#9888;

- [ ] I have run Acceptance Test for my changes. Reference: [Pre-merge Checklist](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3099232802/Pre-Merge+Checklist)
- [ ] I have run Regression CI for my changes, `automated-full-regression-tests` or `automated-feature-regression-tests`
  - Please provide the link to the corresponding e2e test reporter
- [ ] This change is related to AI workflow and I have run AI data whisperer pre-merge CI (Comment `web-dossier-m2021-stage-0-datawhisper-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to custom applications and I have run custom app pre-merge CI (Comment `web-dossier-m2021-stage-0-customapp-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to share with acl and I have run share with acl pre-merge CI (Comment `web-dossier-m2021-stage-0-sharewithacl-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to aibot and I have run aibot pre-merge CI (Comment `web-dossier-m2021-stage-0-ai-chatbot-system-test` to trigger the test), please list the test result
- [ ] This change is related to auto data model and I have run auto data model pre-merge CI (Comment `web-dossier-m2021-stage-0-auto-data-model-premerge-system-test` to trigger the test), please list the test result
- [ ] This change may impact performance and I have run performance pre-merge CI (Comment `web-dossier-m2021-stage-0-performance-system-test` to trigger the test), please list the test result
- [ ] This change is related to embeded-bi-sdk and I have run embeded-bi-sdk pre-merge CI (Comment `web-dossier-m2021-stage-0-premerge-system-test-embeding-sdk` to trigger the test), please list the test result

## Test Suggestions

Please list the affected scenarios and components here, and give test suggestions to SETs.

&#9888; You should also list your self test cases(if any) here since SET also need them.

## If this is a HotFix/Patch Branch PR

<details>

<summary>Click to expand</summary>

<!--
The following is the comment template to include the key information about the change and its inclusion to the build.
-->

The PR is to merge code change of DE-XYZ (tracked by PR #98765) from source_branch to 11.5.x Update branch.

- [ ] **Project to compile**
      web-dossier
- [ ] **Files to deliver**
      MicroStrategyLibrary.war

</details>

## CI Job Helper

<details>

<summary>Click to expand</summary>

- [Troubleshooting of the CI Jobs when failing](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#Troubleshooting-of-the-CI-Jobs-when-failing)
- [How to re-trigger the CI automation jobs](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#5.-Re-trigger-the-CI-jobs)
- [CI automation job environments info](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#3.1-I-Server-Connection-information-for-each-job-(DO-NOT-MODIFY-object-in-the-environment))

</details>

### Run manually triggered CI pipelines/automations

- Run Library full regression(900+ cases): `automated-full-regression-tests`
- Run Library regression related to features: `automated-feature-regression-tests: {feature1,feature2}`
  - Get friendly recipe for all features: `automated-feature-regression-tests-recipe`. 
- Run Library regression related to test cases: `automated-testcase-regression-tests: {tc1,tc2}`
- AI data whisperer pre-merge CI: `web-dossier-m2021-stage-0-datawhisper-premerge-tests`
- custom app pre-merge CI: `web-dossier-m2021-stage-0-customapp-premerge-tests`
- share with ACL pre-merge CI: `web-dossier-m2021-stage-0-sharewithacl-premerge-tests`
- automated-bundle-diff: `automated-bundle-diff`
- AI bot pre-merge CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test`
- AI bot full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-aibot-CI`
- Auto answer full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-autoanswer-CI`
- AI bot and auto answer full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-allAI-CI`
- Bot2.0 pre-merge CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-ab2-CI`
- Performance pre-merge CI: `web-dossier-m2021-stage-0-performance-system-test`
- embeded-bi-sdk pre-merge CI: `web-dossier-m2021-stage-0-premerge-system-test-embeding-sdk`
- <details><summary>manual configuration needed features for regression CI</summary>
  
  -  [How to Turn On Feature Flag](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/4018245367/How+to+Turn+On+Feature+Flag) 
  - `automated-feature-regression-tests: {ReportViewFilter,DossierLinkingPassIncanvasSelector}`
</details>


### Commits

- 4c98b70cff8b543bc40f8e5eb166c16c73270f29 add userCommentsEnabled user pref
- 3d99f4ae9e94c0eba7bf0871a72486133567eac2 support user comments for report save/saveas workflow
- d033368a31185807c1bf5d5438516ab076effe10 support change journal for report/dashboard save workflow
- cf2c5a1c104ae443c3554b2ae163f2a72e7062db support required user comment in save/saveAs workflow
- 0a12cf229eaaac5e01176c9446b667466cc092ab rollback changes for user comment user pref settings
- cb6379c97579d102c432e65e29ff7b6117e11868 Merge branch 'm2021' of https://github.com/mstr-kiai/web-dossier into…
… zdeng_usercommentspref
- 301d87e934f82673afa9673cab7b1611c951e2a0 hide dont-show-again checkbox in UserCommentDialog
- f2ab51d5cac7eab4f285a1595da8f14c0ccfc7af fix ReportSave.test.js
- 7eef0289e3f3af272a923735268dccf864b6dbc2 refactor user comment dialog callbacks in report save workflow
- d50909df8c2f262964d2bcfb445a259b4e742f01 Merge branch 'm2021' of https://github.com/mstr-kiai/web-dossier into…
… zdeng_usercommentspref
- b7da547dc14c5e0972f746d280ef8b458de71543 fix premerge e2e tests
- 09670e6115a74c86c02503deabad38f84fef572b temp disable premerge e2e test

## PR-23777

- Repository: mstr-kiai/web-dossier
- URL: https://github.com/mstr-kiai/web-dossier/pull/23777
- State: merged
- Title: BCED-6194; Support disable user comments in save/saveas workflow

### Description

## JIRA [JIRA ID](https://strategyagile.atlassian.net/browse/)

## Description
Support disable user comments in save/saveas workflow
check iserver public settings for mandatory user comment setting
support user comments for rwd saveAs workflow

## Root Cause

Please explain what causes the issue

## Fix/Solution Discussion

Please summarize what the code change is. If there're alternative ways to address the issue, please provide the reasoning why we picked current approach. And please list any dependencies if there's any.

### Risk introduced by the fix

- [ ] Low
- [ ] Medium
- [ ] High

### Self Test &#9888;

- [ ] I have run Acceptance Test for my changes. Reference: [Pre-merge Checklist](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3099232802/Pre-Merge+Checklist)
- [ ] I have run Regression CI for my changes, `automated-full-regression-tests` or `automated-feature-regression-tests`
  - Please provide the link to the corresponding e2e test reporter
- [ ] This change is related to AI workflow and I have run AI data whisperer pre-merge CI (Comment `web-dossier-m2021-stage-0-datawhisper-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to custom applications and I have run custom app pre-merge CI (Comment `web-dossier-m2021-stage-0-customapp-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to share with acl and I have run share with acl pre-merge CI (Comment `web-dossier-m2021-stage-0-sharewithacl-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to aibot and I have run aibot pre-merge CI (Comment `web-dossier-m2021-stage-0-ai-chatbot-system-test` to trigger the test), please list the test result
- [ ] This change is related to auto data model and I have run auto data model pre-merge CI (Comment `web-dossier-m2021-stage-0-auto-data-model-premerge-system-test` to trigger the test), please list the test result
- [ ] This change may impact performance and I have run performance pre-merge CI (Comment `web-dossier-m2021-stage-0-performance-system-test` to trigger the test), please list the test result
- [ ] This change is related to embeded-bi-sdk and I have run embeded-bi-sdk pre-merge CI (Comment `web-dossier-m2021-stage-0-premerge-system-test-embeding-sdk` to trigger the test), please list the test result

## Test Suggestions

Please list the affected scenarios and components here, and give test suggestions to SETs.

&#9888; You should also list your self test cases(if any) here since SET also need them.

## If this is a HotFix/Patch Branch PR

<details>

<summary>Click to expand</summary>

<!--
The following is the comment template to include the key information about the change and its inclusion to the build.
-->

The PR is to merge code change of DE-XYZ (tracked by PR #98765) from source_branch to 11.5.x Update branch.

- [ ] **Project to compile**
      web-dossier
- [ ] **Files to deliver**
      MicroStrategyLibrary.war

</details>

## CI Job Helper

<details>

<summary>Click to expand</summary>

- [Troubleshooting of the CI Jobs when failing](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#Troubleshooting-of-the-CI-Jobs-when-failing)
- [How to re-trigger the CI automation jobs](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#5.-Re-trigger-the-CI-jobs)
- [CI automation job environments info](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#3.1-I-Server-Connection-information-for-each-job-(DO-NOT-MODIFY-object-in-the-environment))

</details>

### Run manually triggered CI pipelines/automations

- Run Library full regression(900+ cases): `automated-full-regression-tests`
- Run Library regression related to features: `automated-feature-regression-tests: {feature1,feature2}`
  - Get friendly recipe for all features: `automated-feature-regression-tests-recipe`. 
- Run Library regression related to test cases: `automated-testcase-regression-tests: {tc1,tc2}`
- AI data whisperer pre-merge CI: `web-dossier-m2021-stage-0-datawhisper-premerge-tests`
- custom app pre-merge CI: `web-dossier-m2021-stage-0-customapp-premerge-tests`
- share with ACL pre-merge CI: `web-dossier-m2021-stage-0-sharewithacl-premerge-tests`
- automated-bundle-diff: `automated-bundle-diff`
- AI bot pre-merge CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test`
- AI bot full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-aibot-CI`
- Auto answer full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-autoanswer-CI`
- AI bot and auto answer full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-allAI-CI`
- Bot2.0 pre-merge CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-ab2-CI`
- Performance pre-merge CI: `web-dossier-m2021-stage-0-performance-system-test`
- embeded-bi-sdk pre-merge CI: `web-dossier-m2021-stage-0-premerge-system-test-embeding-sdk`
- <details><summary>manual configuration needed features for regression CI</summary>
  
  -  [How to Turn On Feature Flag](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/4018245367/How+to+Turn+On+Feature+Flag) 
  - `automated-feature-regression-tests: {ReportViewFilter,DossierLinkingPassIncanvasSelector}`
</details>


### Commits

- 966636fd484aca5aa009e59893966e5a4e375a15 Support disable user comments in save/saveas workflow
- b75b1860d761732032566024291956ef74598247 Fetch iserver public settings on app rendered
- 1c89b2672a42d44794dd1797e4230fa3ddcbb0b8 refactor dashboard/report save/saveas workflow with user comments
- 30ba06ea0d997452f3c2cda371f174cf8348335a support user comments for rwd saveAs workflow
- e359a6da41a42426b0f1046b2307063ecc68969a check iserver public settings for mandatory user comment setting
- 144e2409c1bcb4d80b55cb52052716c4ea355544 support user comments for rwd save workflow
- 3c440a5ae59aa33ffca2b8d0622da7218b5f93ef remove unexpected dev log

## PR-23824

- Repository: mstr-kiai/web-dossier
- URL: https://github.com/mstr-kiai/web-dossier/pull/23824
- State: merged
- Title: ACIT-6780; rgu; Allow authors to enter Change Journal comments before saving changes for AI Bots/ADC

### Description

## JIRA [ACIT-6780](https://strategyagile.atlassian.net/browse/ACIT-6780)

## Description

Please give a brief description on what the issue is. Add links to the Jira item, design document or UX specs.

## Root Cause

Please explain what causes the issue

## Fix/Solution Discussion

Please summarize what the code change is. If there're alternative ways to address the issue, please provide the reasoning why we picked current approach. And please list any dependencies if there's any.

### Risk introduced by the fix

- [ ] Low
- [ ] Medium
- [ ] High

### Self Test &#9888;

- [ ] I have run Acceptance Test for my changes. Reference: [Pre-merge Checklist](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3099232802/Pre-Merge+Checklist)
- [ ] I have run Regression CI for my changes, `automated-full-regression-tests` or `automated-feature-regression-tests`
  - Please provide the link to the corresponding e2e test reporter
- [ ] This change is related to AI workflow and I have run AI data whisperer pre-merge CI (Comment `web-dossier-m2021-stage-0-datawhisper-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to custom applications and I have run custom app pre-merge CI (Comment `web-dossier-m2021-stage-0-customapp-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to share with acl and I have run share with acl pre-merge CI (Comment `web-dossier-m2021-stage-0-sharewithacl-premerge-tests` to trigger the test), please list the test result
- [ ] This change is related to aibot and I have run aibot pre-merge CI (Comment `web-dossier-m2021-stage-0-ai-chatbot-system-test` to trigger the test), please list the test result
- [ ] This change is related to auto data model and I have run auto data model pre-merge CI (Comment `web-dossier-m2021-stage-0-auto-data-model-premerge-system-test` to trigger the test), please list the test result
- [ ] This change may impact performance and I have run performance pre-merge CI (Comment `web-dossier-m2021-stage-0-performance-system-test` to trigger the test), please list the test result
- [ ] This change is related to embeded-bi-sdk and I have run embeded-bi-sdk pre-merge CI (Comment `web-dossier-m2021-stage-0-premerge-system-test-embeding-sdk` to trigger the test), please list the test result

## Test Suggestions

Please list the affected scenarios and components here, and give test suggestions to SETs.

&#9888; You should also list your self test cases(if any) here since SET also need them.

## If this is a HotFix/Patch Branch PR

<details>

<summary>Click to expand</summary>

<!--
The following is the comment template to include the key information about the change and its inclusion to the build.
-->

The PR is to merge code change of DE-XYZ (tracked by PR #98765) from source_branch to 11.5.x Update branch.

- [ ] **Project to compile**
      web-dossier
- [ ] **Files to deliver**
      MicroStrategyLibrary.war

</details>

## CI Job Helper

<details>

<summary>Click to expand</summary>

- [Troubleshooting of the CI Jobs when failing](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#Troubleshooting-of-the-CI-Jobs-when-failing)
- [How to re-trigger the CI automation jobs](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#5.-Re-trigger-the-CI-jobs)
- [CI automation job environments info](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/3543863228/web-dossier+Pre-Merge+CI+Guideline#3.1-I-Server-Connection-information-for-each-job-(DO-NOT-MODIFY-object-in-the-environment))

</details>

### Run manually triggered CI pipelines/automations

- Run Library full regression(900+ cases): `automated-full-regression-tests`
- Run Library regression related to features: `automated-feature-regression-tests: {feature1,feature2}`
  - Get friendly recipe for all features: `automated-feature-regression-tests-recipe`. 
- Run Library regression related to test cases: `automated-testcase-regression-tests: {tc1,tc2}`
- AI data whisperer pre-merge CI: `web-dossier-m2021-stage-0-datawhisper-premerge-tests`
- custom app pre-merge CI: `web-dossier-m2021-stage-0-customapp-premerge-tests`
- share with ACL pre-merge CI: `web-dossier-m2021-stage-0-sharewithacl-premerge-tests`
- automated-bundle-diff: `automated-bundle-diff`
- AI bot pre-merge CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test`
- AI bot full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-aibot-CI`
- Auto answer full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-autoanswer-CI`
- AI bot and auto answer full regression CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-regression-allAI-CI`
- Bot2.0 pre-merge CI: `web-dossier-m2021-stage-0-ai-chatbot-system-test $premerge-ab2-CI`
- Performance pre-merge CI: `web-dossier-m2021-stage-0-performance-system-test`
- embeded-bi-sdk pre-merge CI: `web-dossier-m2021-stage-0-premerge-system-test-embeding-sdk`
- <details><summary>manual configuration needed features for regression CI</summary>
  
  -  [How to Turn On Feature Flag](https://microstrategy.atlassian.net/wiki/spaces/TTAWC/pages/4018245367/How+to+Turn+On+Feature+Flag) 
  - `automated-feature-regression-tests: {ReportViewFilter,DossierLinkingPassIncanvasSelector}`
</details>


### Commits

- 7c371c2e1a1978642421f4e8ced0c3d7c3315fea ACIT-6780; rgu; Allow authors to enter Change Journal comments before…
… saving changes for AI Bots/ADC
- d1237ef12e5c581d898759da32cd4d9ca65e7ee0 fix ut

## PR-823

- Repository: mstr-kiai/workstation-homescreen-admin
- URL: https://github.com/mstr-kiai/workstation-homescreen-admin/pull/823
- State: merged
- Title: BCIN-8774; Add User Comment Application Setting

### Description

## Summary
Add new "User Comment" application setting to the Environment Settings UI, allowing administrators to control whether users can add comments when creating or editing objects.

## Changes

### Frontend (workstation-homescreen-admin)
- **UI Component**: Added User Comment section under GLOBAL SETTINGS with NEW badge
- **Version Check**: Feature visible only for Library Server >= 11.6.0700
- **i18n**: Added `user_comment` and `user_comment_desc` strings
- **Constants**: Added `ALLOW_USER_COMMENT` and `LIBRARY_SERVER_SUPPORT_USER_COMMENT`
- **Handler**: Implemented `handleAllowUserCommentChange` for state updates
- **Save Logic**: Strip `allowUserComment` from config for older versions
- **Styling**: Added CSS for user comment section with background and badge styling

### Modified Files
- `production/locale/en.json` - i18n strings
- `production/src/modules/components/HomeScreenConfigConstant.tsx` - constants
- `production/src/modules/components/scss/HomeScreenGeneral.scss` - styling
- `production/src/modules/components/views/HomeScreenConfigEditor.tsx` - save handler
- `production/src/modules/components/views/HomeScreenGeneral.tsx` - UI component
- `production/src/utils/index.tsx` - version constant

## Testing
- Manual testing required in environment >= 11.6.0700
- Verify checkbox appears under GLOBAL SETTINGS
- Verify default checked state
- Verify persistence on save/reload
- Verify property stripped for older versions

## Backward Compatibility
- Default value: `true` (enabled)
- Legacy configs without this field: treated as `true`
- Version check ensures property not sent to servers < 11.6.0700

### Commits

- db10aeb64ed7cefdea76bf757cc625cc222a8439 Add User Comment application setting
- Add allowUserComment field to general settings UI
- Add i18n strings for user comment feature
- Add version check (11.6.0700) for backward compatibility
- Add ALLOW_USER_COMMENT constant
- Add handleAllowUserCommentChange handler
- Add UI section with NEW badge under GLOBAL SETTINGS
- Add CSS styling for user comment section
- Strip allowUserComment on save for older versions
- 601940c0ed7b6077b5c0679e9ae499fdf86efd2a Move User Comment to More Settings
- f31571fc0a591d626fc83eba51cd4072d0517682 Fix version check parameter
- d6c64b5c318bf33c6480e66f078c4346d9fa435a Update User Comment UI to match spec design
- 7d87b674cdc857edd7e19566236d7608b28cd6cb Fix i18n strings and remove NEW badge
- 9bb77a9dbe5ed73426eae6741371e61d4d0f0d76 Add allowUserComment default value to initial state
- 1d03fb7ec2fe3db00d311accfdde3c2ed86eb82b Revert locale/en.json - remove user_comment strings
- acbf868c61ede7be25d458f63cf3af456b94d608 Rename allowUserComment to allowUserComments (plural)
- 5d26f9c3cc835dedd80f57d11ca34963109b7d3f BCIN-8889; polish ui and string
- 03c44052394d831ab0df2e7ce9c3ab1f5b3fce05 change version number
- 19eb661f8e8cc0f70345a10ee3136d8b9779e949 Merge branch 'm2021' into feature-add-user-comment-setting
- 21b3faf9a4186e034c01e371da110d80c6dec41f reuse version

## PR-3834

- Repository: mstr-modules/ai-chatbot
- URL: https://github.com/mstr-modules/ai-chatbot/pull/3834
- State: merged
- Title: ACIT-6780; rgu; pass user comment for saving changes for AI Bot

### Description

# JIRA [ACIT-6780](https://strategyagile.atlassian.net/browse/ACIT-6780)

_Please give a brief description on what the pull request is about. This could include implementation details, the root cause of the defect, impact on existing code, etc._

## Type of change
- [ ] **Patch** Bug fix, refactoring, style or small changes
- [ ] **Minor** New components, new UX/UI or other big non-breaking changes
- [ ] **Major** Breaking changes

## Checklist

- [ ] We recommend **not to bump the version number in the package.json file manually**.
  - To see whether the automic version bump is successful, please visit the following link:
    - For the main branch m2021, visit <https://jenkins.internal.microstrategy.com/buildStatus/icon?job=ai-chatbot-.-m2021-.-stage-0-schedule-update>
    - For release branch, visit `https://jenkins.internal.microstrategy.com/buildStatus/icon?job=ai-chatbot-.-${releaseBranch}-.-stage-0-schedule-update`
  - If you want to update the version number as soon as possible, please refer to [BRANCHING_VERSION.md](../blob/m2021/BRANCHING_VERSION.md)
  - If you want to update the version number manually, please refer to [BRANCHING_VERSION.md](../blob/m2021/BRANCHING_VERSION.md)
- [ ] My code is commented, particularly in hard-to-understand areas

### Unit Test
- [ ] Unit tests updated and passed
- [ ] New unit tests added

### Self Test &#9888;
- [ ] Comment `ai-chatbot-m2021-stage-0-system-premerge-test` to trigger aibot premerge sanity test
- [ ] Comment `ai-chatbot-m2021-stage-0-system-premerge-test $premerge-regression-aibot-CI` to trigger aibot premerge regression test
- [ ] Comment `ai-chatbot-m2021-stage-0-system-premerge-test $premerge-ab2-CI` to trigger Bot2.0 premerge sanity test

### Internationalization
- [ ] Strings are localized and display the translated values.
- [ ] New strings have been added (or existing strings are updated) (add PR link here) before this PR is merged.

### Accessibility
- [ ] Interactive elements are both mouse and keyboard accessible (e.g. tabIndex).
- [ ] Mouse event handlers have corresponding keyboard event handlers. (e.g. onMouseLeave + onBlur).

## Todos
1. Anything left in this PR, or could be done in the future


### Commits

- eb8491b266434601ded39ea6266d47730a019515 ACIT-6780; rgu; pass user comment for saving changes for AI Bot

## PR-1081

- Repository: mstr-modules/mstr-icons
- URL: https://github.com/mstr-modules/mstr-icons/pull/1081
- State: merged
- Title: BCED-6194; update library icon fonts

### Description

# Figma link(s)

*Please provide the Figma link(s) to the SVG(s).*

# Jira [<JIRA_ID>](https://strategyagile.atlassian.net/browse/<JIRA_ID>)

*Please provide a brief description of what this pull request is about. This may include implementation details, the root cause of the defect, impact on existing code, etc.*

## Type of change

* [ ] **Patch** Bug fix, refactoring, style, or small changes
* [ ] **Minor** New components, new UX/UI, or other large non-breaking changes
* [ ] **Major** Breaking changes

## Checklist

* [ ] The version number has been [bumped]
* [ ] At least one commit includes the Jira ticket ID
* [ ] My code is commented, particularly in hard-to-understand areas
* [ ] UX/UI has been reviewed by a UX Designer

### Unit Test

* [ ] Unit tests updated and passed
* [ ] New unit tests added

### Internationalization

* [ ] Strings are localized and display translated values
* [ ] New strings have been added, or existing strings have been updated, before this PR is merged. Add the PR link here:

### Accessibility

* [ ] Interactive elements are both mouse and keyboard accessible, for example via `tabIndex`
* [ ] Mouse event handlers have corresponding keyboard event handlers, for example `onMouseLeave` + `onBlur`

## Todos

1. Anything left in this PR, or anything that could be done in the future


### Commits

- 1910d2ada376a2e1ed7ecda5eb7c43adf7d15c11 update library icon fonts
- 8d5965dfaddcf77652d9de7af363ab3a21063be8 v2.61.69

