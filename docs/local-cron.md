# Local Cron Setup

For running QA skills locally without Jenkins. Two options: macOS launchd or Linux crontab.

## macOS — launchd

launchd is preferred over crontab on macOS because it handles wake-from-sleep and logs to the system.

Create `~/Library/LaunchAgents/com.qa-skills.daily-rca.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.qa-skills.daily-rca</string>

    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>-c</string>
        <string>source "$HOME/.nvm/nvm.sh" &amp;&amp; nvm use 22 &amp;&amp; cd "$HOME/.qa-skills" &amp;&amp; bin/qa-skills run rca</string>
    </array>

    <key>EnvironmentVariables</key>
    <dict>
        <key>TEAMS_WEBHOOK_URL</key>
        <string>YOUR_WEBHOOK_URL_HERE</string>
        <key>FEISHU_APP_ID</key>
        <string>YOUR_APP_ID_HERE</string>
        <key>FEISHU_APP_SECRET</key>
        <string>YOUR_APP_SECRET_HERE</string>
        <key>FEISHU_CHAT_ID</key>
        <string>YOUR_CHAT_ID_HERE</string>
        <key>HOME</key>
        <string>/Users/YOUR_USERNAME</string>
    </dict>

    <!-- 8:00 AM daily (adjust timezone offset to match your local time) -->
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key>
        <integer>8</integer>
        <key>Minute</key>
        <integer>0</integer>
    </dict>

    <key>StandardOutPath</key>
    <string>/tmp/qa-skills-rca.log</string>

    <key>StandardErrorPath</key>
    <string>/tmp/qa-skills-rca.err</string>
</dict>
</plist>
```

Load and start:
```bash
launchctl load ~/Library/LaunchAgents/com.qa-skills.daily-rca.plist
launchctl start com.qa-skills.daily-rca
```

Check status:
```bash
launchctl list | grep qa-skills
tail -f /tmp/qa-skills-rca.log
```

Unload:
```bash
launchctl unload ~/Library/LaunchAgents/com.qa-skills.daily-rca.plist
```

---

## Linux — crontab

```bash
crontab -e
```

Add this line (adjust path and credentials):
```cron
# Daily RCA at 8:00 AM (server must be in Asia/Shanghai timezone)
0 8 * * 1-5 source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd "$HOME/.qa-skills" && bin/qa-skills run rca >> /tmp/qa-skills-rca.log 2>&1
```

To set the timezone for cron on Linux, either:
1. Set `TZ` in crontab header: add `TZ=Asia/Shanghai` as the first line
2. Or prefix the command: `TZ=Asia/Shanghai`

Recommended approach:
```cron
TZ=Asia/Shanghai
0 8 * * 1-5 source "$HOME/.nvm/nvm.sh" && nvm use 22 && cd "$HOME/.qa-skills" && TEAMS_WEBHOOK_URL="..." bin/qa-skills run rca
```

> **Security:** Store credentials in a `.env` file at `~/.qa-skills/.env` rather than embedding in crontab. The `setup` and `bin/qa-skills` scripts load `.env` automatically.
