# Offline guard (test-setup/harness-scorecard-offline.mjs): HARNESS_JIRA_REST_LIB for every
# harness-scorecard test, so jira-read.sh / jira-label.sh without a test's own fake never reach Jira.
# Every helper of jira-cli's jira-rest.sh fails, saying so on stderr and on stdout (jira-read.sh
# silences the helpers' stderr, so stdout is where a test can see that the stub answered).
real_jira_blocked() {
  printf 'REAL_JIRA_BLOCKED_IN_TESTS\n' >&2
  printf 'REAL_JIRA_BLOCKED_IN_TESTS\n'
  return 1
}
jira_config_login() { real_jira_blocked; }
jira_user_email() { real_jira_blocked; }
jira_require_runtime() { real_jira_blocked; }
jira_curl_credentials() { real_jira_blocked; }
jira_api_base() { real_jira_blocked; }
jira_curl_json() { real_jira_blocked; }
