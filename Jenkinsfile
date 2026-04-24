pipeline {
    agent any

    triggers {
        // 8:00 AM Shanghai (Asia/Shanghai) on weekdays
        // TZ is specified inline so this works regardless of Jenkins server timezone
        cron(TZ='Asia/Shanghai', '0 8 * * 1-5')
    }

    environment {
        // Injected as env vars — never passed as CLI positional args
        TEAMS_WEBHOOK_URL = credentials('teams-webhook-url')
        FEISHU_APP_ID     = credentials('feishu-app-id')
        FEISHU_APP_SECRET = credentials('feishu-app-secret')
        FEISHU_CHAT_ID    = credentials('feishu-chat-id')
        JIRA_API_TOKEN    = credentials('jira-api-token')
        JIRA_BASE_URL     = credentials('jira-base-url')
    }

    stages {
        stage('Setup') {
            steps {
                sh './setup --ci'
            }
        }

        stage('Test') {
            steps {
                sh 'npm run check:fixtures'
                sh 'npm test'
            }
        }

        stage('Daily RCA') {
            steps {
                sh 'bin/qa-skills run rca'
            }
        }
    }

    post {
        success {
            // TEAMS_WEBHOOK_URL is available as env var — teams-send reads it automatically
            sh 'bin/teams-send "Daily RCA completed successfully"'
        }
        failure {
            sh 'bin/teams-send "Daily RCA FAILED — check ${BUILD_URL}"'
        }
    }
}
