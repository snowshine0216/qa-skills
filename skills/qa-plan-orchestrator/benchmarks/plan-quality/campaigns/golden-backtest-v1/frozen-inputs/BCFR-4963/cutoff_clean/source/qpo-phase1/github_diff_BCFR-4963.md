Evidence-Status: available

# GitHub Diff: BCFR-4963

## Keys Searched

| key | relation | searched | matches | source |
|----|--------|--------|-------|-------|
| BCFR-4230 | child | yes | 0 | dispatch_key_set |
| BCFR-4963 | child | yes | 0 | dispatch_key_set |
| BCFR-5374 | child | yes | 0 | dispatch_key_set |
| BCFR-5375 | child | yes | 3 | dispatch_key_set |
| BCFR-5376 | child | yes | 0 | dispatch_key_set |
| BCFR-5377 | child | yes | 1 | dispatch_key_set |
| BCFR-5378 | child | yes | 0 | dispatch_key_set |
| BCFR-5403 | child | yes | 0 | dispatch_key_set |

## PR-12946

- Repository: mstr-kiai/server
- URL: https://github.com/mstr-kiai/server/pull/12946
- State: merged
- Title: BCFR-5375; DDA dynamic optimize

### Description

<!-- Defect template for SR -->
# Fix for [DE123456](https://rally1.rallydev.com/#/78412000844d/detail/defect/271335068656)
## Root cause
## Solution
## SET test suggestion
## PR dependency
<!-- List the PRs need to be merged prior to the current one -->

# Pre-checkin check-list
- [ ] Design status is PD4 or CR4 (for logic refactoring).
- [ ] Confirmed no security risks (listed in [Security-check-list-(SR-Intelligence)](https://github.microstrategy.com/Tech/Server/wiki/Security-check-list-(SR-Intelligence)) or [Security-check-list-(SR-Gateway)](https://github.microstrategy.com/Tech/Server/wiki/Gateway-Security-Check-List)) introduced
- [ ] UT is added to cover the code change, or exception approved by Transversals
- [ ] Memory leak check (manual test or GAS)
- [ ] ABA test passed(specify which ABAs have been run and the result)
    - [ ] Confirmed with SETs that ABAs contain their recommended ones to cover the relevant functionalities.
- [ ] Smoke test passed
- [ ]  If there is code refactoring, it is done in a single and dedicated commit.
    - [ ] (for code reviewer) I have reviewed the code refactoring commit with special attention and confirmed its behavior is identical to the one before refactoring.
- [ ] For new REST endpoint, api documentation is added to [api-docs](https://github.microstrategy.com/Tech/Server/blob/m2021/Kernel/SourceCode/DSSRESTServices/api-docs/yamls/openapi/openapi.yaml) 

> If you have questions to ask or solutions to share on pre-merge CI pipeline, please visit [Pre-merge CI Pipeline FAQ](https://microstrategy.atlassian.net/wiki/spaces/TECServer/pages/1232700935/Server+Pipeline+Build+Common+Errors+and+Solutions)


### Commits

- e3718bb562ded34ed7ad50b6142e13583968eaa8 DDA dynamic optimize

## PR-12990

- Repository: mstr-kiai/server
- URL: https://github.com/mstr-kiai/server/pull/12990
- State: merged
- Title:  BCFR-5375; DDA dynamic refine

### Description

<!-- Defect template for SR -->
# Fix for [DE123456](https://rally1.rallydev.com/#/78412000844d/detail/defect/271335068656)
## Root cause
## Solution
## SET test suggestion
## PR dependency
<!-- List the PRs need to be merged prior to the current one -->

# Pre-checkin check-list
- [ ] Design status is PD4 or CR4 (for logic refactoring).
- [ ] Confirmed no security risks (listed in [Security-check-list-(SR-Intelligence)](https://github.microstrategy.com/Tech/Server/wiki/Security-check-list-(SR-Intelligence)) or [Security-check-list-(SR-Gateway)](https://github.microstrategy.com/Tech/Server/wiki/Gateway-Security-Check-List)) introduced
- [ ] UT is added to cover the code change, or exception approved by Transversals
- [ ] Memory leak check (manual test or GAS)
- [ ] ABA test passed(specify which ABAs have been run and the result)
    - [ ] Confirmed with SETs that ABAs contain their recommended ones to cover the relevant functionalities.
- [ ] Smoke test passed
- [ ]  If there is code refactoring, it is done in a single and dedicated commit.
    - [ ] (for code reviewer) I have reviewed the code refactoring commit with special attention and confirmed its behavior is identical to the one before refactoring.
- [ ] For new REST endpoint, api documentation is added to [api-docs](https://github.microstrategy.com/Tech/Server/blob/m2021/Kernel/SourceCode/DSSRESTServices/api-docs/yamls/openapi/openapi.yaml) 

> If you have questions to ask or solutions to share on pre-merge CI pipeline, please visit [Pre-merge CI Pipeline FAQ](https://microstrategy.atlassian.net/wiki/spaces/TECServer/pages/1232700935/Server+Pipeline+Build+Common+Errors+and+Solutions)


### Commits

- 7ccc41dd752b8640185f6c430e4093c37d3e9e0d DDA dynamic refine
- 94953afc96e4c760b611f2d49c9db8687cf4143f DDA dynamic add parent UC

## PR-13003

- Repository: mstr-kiai/server
- URL: https://github.com/mstr-kiai/server/pull/13003
- State: merged
- Title:  BCFR-5375; parallel retrieval

### Description

<!-- Defect template for SR -->
# Fix for [DE123456](https://rally1.rallydev.com/#/78412000844d/detail/defect/271335068656)
## Root cause
## Solution
## SET test suggestion
## PR dependency
<!-- List the PRs need to be merged prior to the current one -->

# Pre-checkin check-list
- [ ] Design status is PD4 or CR4 (for logic refactoring).
- [ ] Confirmed no security risks (listed in [Security-check-list-(SR-Intelligence)](https://github.microstrategy.com/Tech/Server/wiki/Security-check-list-(SR-Intelligence)) or [Security-check-list-(SR-Gateway)](https://github.microstrategy.com/Tech/Server/wiki/Gateway-Security-Check-List)) introduced
- [ ] UT is added to cover the code change, or exception approved by Transversals
- [ ] Memory leak check (manual test or GAS)
- [ ] ABA test passed(specify which ABAs have been run and the result)
    - [ ] Confirmed with SETs that ABAs contain their recommended ones to cover the relevant functionalities.
- [ ] Smoke test passed
- [ ]  If there is code refactoring, it is done in a single and dedicated commit.
    - [ ] (for code reviewer) I have reviewed the code refactoring commit with special attention and confirmed its behavior is identical to the one before refactoring.
- [ ] For new REST endpoint, api documentation is added to [api-docs](https://github.microstrategy.com/Tech/Server/blob/m2021/Kernel/SourceCode/DSSRESTServices/api-docs/yamls/openapi/openapi.yaml) 

> If you have questions to ask or solutions to share on pre-merge CI pipeline, please visit [Pre-merge CI Pipeline FAQ](https://microstrategy.atlassian.net/wiki/spaces/TECServer/pages/1232700935/Server+Pipeline+Build+Common+Errors+and+Solutions)


### Commits

- d0379fc5971630b2f00b9f6638d1e322ad6babb2 BCFR-5375; parallel retrieval

## PR-13095

- Repository: mstr-kiai/server
- URL: https://github.com/mstr-kiai/server/pull/13095
- State: merged
- Title: BCFR-5377; parallel execution only default ON

### Description

<!-- Defect template for SR -->
# Fix for [DE123456](https://rally1.rallydev.com/#/78412000844d/detail/defect/271335068656)
## Root cause
## Solution
## SET test suggestion
## PR dependency
<!-- List the PRs need to be merged prior to the current one -->

# Pre-checkin check-list
- [ ] Design status is PD4 or CR4 (for logic refactoring).
- [ ] Confirmed no security risks (listed in [Security-check-list-(SR-Intelligence)](https://github.microstrategy.com/Tech/Server/wiki/Security-check-list-(SR-Intelligence)) or [Security-check-list-(SR-Gateway)](https://github.microstrategy.com/Tech/Server/wiki/Gateway-Security-Check-List)) introduced
- [ ] UT is added to cover the code change, or exception approved by Transversals
- [ ] Memory leak check (manual test or GAS)
- [ ] ABA test passed(specify which ABAs have been run and the result)
    - [ ] Confirmed with SETs that ABAs contain their recommended ones to cover the relevant functionalities.
- [ ] Smoke test passed
- [ ]  If there is code refactoring, it is done in a single and dedicated commit.
    - [ ] (for code reviewer) I have reviewed the code refactoring commit with special attention and confirmed its behavior is identical to the one before refactoring.
- [ ] For new REST endpoint, api documentation is added to [api-docs](https://github.microstrategy.com/Tech/Server/blob/m2021/Kernel/SourceCode/DSSRESTServices/api-docs/yamls/openapi/openapi.yaml) 

> If you have questions to ask or solutions to share on pre-merge CI pipeline, please visit [Pre-merge CI Pipeline FAQ](https://microstrategy.atlassian.net/wiki/spaces/TECServer/pages/1232700935/Server+Pipeline+Build+Common+Errors+and+Solutions)


### Commits

- 4ca32d2a127906b8ddaef09b5c7e234e73a60708 parallel execution only default ON

