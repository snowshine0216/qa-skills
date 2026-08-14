pipeline {
    agent any

    triggers {
        // Hourly, 24 hours a day and seven days a week, Asia/Shanghai.
        cron(TZ='Asia/Shanghai', '0 * * * *')
    }

    environment {
        TZ = 'Asia/Shanghai'
        QA_SKILLS_HOME = '/Users/xuyin/Documents/Repository/qa-skills'
        TEAMS_WEBHOOK_URL = credentials('teams-webhook-url')
        FEISHU_APP_ID     = credentials('feishu-app-id')
        FEISHU_APP_SECRET = credentials('feishu-app-secret')
        FEISHU_CHAT_ID    = credentials('feishu-chat-id')
        JIRA_API_TOKEN    = credentials('jira-api-token')
        JIRA_BASE_URL     = credentials('jira-base-url')
    }

    stages {
        stage('Hourly customer-defect-triage') {
            steps {
                dir("${env.QA_SKILLS_HOME}") {
                    sh 'bash skills/customer-defect-triage/scripts/run.sh run-once --output-dir /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
                }
            }
        }
    }
}
