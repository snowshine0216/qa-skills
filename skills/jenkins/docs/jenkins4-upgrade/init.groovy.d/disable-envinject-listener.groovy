// (Blocker 3) Permanently remove EnvInject's EnvInjectComputerListener on each boot.
// That listener propagates the controller's `static final hudson.EnvVars.masterEnvVars`
// onto every agent on connect — impossible on JDK17+ (can't write a static final field),
// so it threw on every agent connection after the JDK21 upgrade. 0 jobs use EnvInject,
// but jenkins-multijob-plugin depends on it, so the plugin must stay loaded — we drop
// only the one broken extension. Replaces the manual Script Console removal you ran after
// every restart. See docs/jenkins4-upgrade/agent-reconnect-runbook.md "Blocker 3".
//
// Host path (bind mount):  /usr/local/jenkins_home/init.groovy.d/disable-envinject-listener.groovy
// In-container path:        /var/jenkins_home/init.groovy.d/disable-envinject-listener.groovy
// Must be readable by the jenkins user:  sudo chown -R 1000:1000 /usr/local/jenkins_home/init.groovy.d

import jenkins.model.Jenkins
import hudson.slaves.ComputerListener

def el = Jenkins.instance.getExtensionList(ComputerListener)
def targets = el.findAll { it.class.name.contains("EnvInjectComputerListener") }
targets.each { el.remove(it) }

println("--> init.groovy.d: removed " + targets.size() +
        " EnvInjectComputerListener extension(s); remaining EnvInject listeners=" +
        el.findAll { it.class.name.contains("EnvInject") }.collect { it.class.name })
