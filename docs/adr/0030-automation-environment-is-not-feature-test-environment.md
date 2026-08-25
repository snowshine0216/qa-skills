# Automation environment is not the Feature test environment

qa-wdio-author runs WDIO against a standing Automation environment (printed default `u6btx`, listed alternate `pq2sm`), not against the Feature test environment a qa-plan-orchestrator / qa-browser-test run used. Object IDs, users, and URLs from a QBT run are evidence about the feature, not bindable defaults for authored automation.

## Considered Options

- Reuse the QBT env and user as WDIO defaults — rejected: QE Library jobs already default to `u6btx`; feature labs are not the nightly/automation fleet.
- Always prompt with no default URL — rejected: the operator asked for printed defaults; `u6btx` is already `libraryTest/Jenkinsfile_web.groovy`'s `TestURL`.
- Skill-created users on the Automation environment — rejected: the skill never creates users or MicroStrategy objects.

## Consequences

- Username has no printed default; halt until the operator types an Automation user they provisioned.
- QBT shards remain optional evidence for *what* to test, not *where* or *as whom*.
- Binding objects on `u6btx` is a separate question from IDs observed on a feature lab.
