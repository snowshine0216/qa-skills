# defect-verify environments

Where a Ready For Validation defect can be verified, and what each env still needs. The source of truth
is `scripts/lib/envs/registry.mjs`; a test keeps this page in step with it. Check live status with:

```bash
bash skills/defect-verify/scripts/run.sh envs            # every env, with QA_ENV_<SLOT> status
bash skills/defect-verify/scripts/run.sh envs BCFR-7079  # a ticket's repro hosts and the --env to pass
```

An env is **supported** when build-inclusion can read its deployed build through a `QA_ENV_<SLOT>_*`
block in the main checkout's `.env`. `<SLOT>` is the host label upper-cased with `-` as `_`
(`tec-l-1219758` → `TEC_L_1219758`). Browser checks still need an account that passes
`bin/strategy-test-account-gate` on that env.

## Supported

### k3s labs (`KIND=k3s`, SSH + `sudo kubectl`)

| Env | SSH | Slot | Browser account (gate) | Notes |
|---|---|---|---|---|
| `tec-l-1183620` | `admin@10.23.39.175` | `TEC_L_1183620` | `QA_LANE_1`, `QA_LIBRARY_AI_ADMIN_2` pass; `mstr1`, `bxu` rejected (bypass) | default env |
| `tec-l-1219758` | `admin@10.23.36.129` | `TEC_L_1219758` | `dm2` (blank password) passes | Data Mask env, about half the RTT queue. The SSH password differs from the other labs |
| `tec-l-1265449` | `admin@10.23.34.157` | `TEC_L_1265449` | not checked yet | the owner gave a blank SSH password, which a blank-password slot can't hold (`SSH_PASS` must be set) |
| `tec-l-1191974` | `admin@10.23.38.154` | `TEC_L_1191974` | not checked yet | 26.11 reference env |
| `tec-l-1301917` | `admin@10.23.39.162` | `TEC_L_1301917` | not checked yet | registered for BCED-8472 (Group editor) |
| `tec-l-1430177` | `admin@10.23.36.177` | `TEC_L_1430177` | repro user `tqmsuser` is rejected (bypass); lane accounts don't exist here | dossier authoring / info window. Build reads work, browser checks need a non-bypass account |

```bash
QA_ENV_TEC_L_1219758_KIND=k3s
QA_ENV_TEC_L_1219758_HOST=10.23.36.129
QA_ENV_TEC_L_1219758_SSH_USER=admin
QA_ENV_TEC_L_1219758_SSH_PASS=<password>
QA_ENV_TEC_L_1219758_LIBRARY_URL=https://tec-l-1219758.labs.microstrategy.com/MicroStrategyLibrary
QA_ENV_TEC_L_1219758_PROXY=http://10.27.7.110:8080
```

The first SSH to a new host has to record its key in `~/.ssh/known_hosts`, because build-inclusion's
non-interactive ssh fails with sshpass exit 6 until it's there. Do this once by hand:
`ssh -o StrictHostKeyChecking=accept-new admin@<ip> true`.

### EKS Anywhere MCI dev envs (`KIND=eks`, via the `eks-env` skill)

| Env | Alias | Slot | Notes |
|---|---|---|---|
| `mci-osk33-dev` | `osk33` | `MCI_OSK33_DEV` | repro user `dr` is rejected (bypass) |
| `mci-o2fz9-dev` | `o2fz9` | `MCI_O2FZ9_DEV` | |
| `mci-pq2sm-dev` | `pq2sm` | `MCI_PQ2SM_DEV` | |
| `mci-u6btx-dev` | `u6btx` | `MCI_U6BTX_DEV` | |

```bash
QA_ENV_MCI_OSK33_DEV_KIND=eks
QA_ENV_MCI_OSK33_DEV_EKS_ALIAS=osk33
QA_ENV_MCI_OSK33_DEV_LIBRARY_URL=https://mci-osk33-dev.hypernow.microstrategy.com/MicroStrategyLibrary
```

build-inclusion reads `spec.imageTags` from the `MstrEnvironment` CR using the kubeconfig in
`EKS_DIR` (default `~/Documents/Repository/eks/<namespace>.kubeconfig`). No configured browser account
passes the gate on these envs yet.

## Coverage of the RTT queue (filter 30581, 27 defects, 2026-11-26)

Counted by each defect's best repro host from `run.sh envs <KEY>`:

| Status | Defects | Which |
|---|---|---|
| `ready` | 7 | tec-l-1183620, tec-l-1430177 (3), osk33, o2fz9, pq2sm |
| `slot-missing` | 13 | all tec-l-1219758 (Data Mask); they become `ready` once `QA_ENV_TEC_L_1219758_SSH_PASS` is set |
| `unsupported` | 4 | tec-l-1249631, hanw16111-test, aqueduct, testanalysis |
| no env named | 3 | the reporter named no host |

Build-inclusion reads now reach 20 of 27 (7 today). Browser accounts that pass the gate are still the narrower limit, see the tables above.

## Unsupported

| Env | Why |
|---|---|
| `tec-l-1249631` | no slot or credentials yet |
| `hanw16111-test` | named customer lab; no slot or credentials |
| `aqueduct` | production (AQDT); not a verification target |
| `testanalysis` | ABA automated-test lab; verify by rerunning the ABA suite, not in a browser |
| `tec-w-*` | every Windows lab (for example `tec-w-006240`); out of scope, so a ticket that names one is skipped |

Any other host a ticket names resolves as `unknown`. Treat it like an unsupported env until it is added
to the registry.

## In the pilot

A sampled defect whose repro env is supported but has no `QA_ENV_<SLOT>` block yet is
`env-not-configured`, and its `unblock` names the missing keys. A defect on an unsupported or unknown
env is `missing-env-or-data`, unless its objects also exist on a configured env.
