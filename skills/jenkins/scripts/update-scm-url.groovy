import jenkins.model.Jenkins
import hudson.plugins.git.GitSCM
import hudson.plugins.git.UserRemoteConfig
import org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition
import org.jenkinsci.plugins.workflow.job.WorkflowJob

def views         = ['ReportEditor', 'CustomAppWebTest', 'SubscriptionWebTest']
def newUrl        = 'https://github.com/mstr-tech/application_jenkins_configfile.git'
def newCredential = '8abe9d29-5b66-4169-9ee4-a6ad0601b9a1'

def updated = []
def skipped = []
def errors  = []

for (viewName in views) {
    def view = Jenkins.instance.getView(viewName)
    if (view == null) {
        errors << "View not found: ${viewName}"
        continue
    }

    for (item in view.items) {
        if (!(item instanceof WorkflowJob)) {
            skipped << "${item.name} (not a Pipeline job)"
            continue
        }

        def definition = item.definition
        if (!(definition instanceof CpsScmFlowDefinition)) {
            skipped << "${item.name} (not SCM-based pipeline)"
            continue
        }

        def scm = definition.scm
        if (!(scm instanceof GitSCM)) {
            skipped << "${item.name} (SCM is not Git)"
            continue
        }

        def oldUrls = scm.userRemoteConfigs*.url.join(', ')

        def newRemotes = scm.userRemoteConfigs.collect { cfg ->
            new UserRemoteConfig(newUrl, cfg.name, cfg.refspec, newCredential)
        }

        def newScm = new GitSCM(
            newRemotes,
            scm.branches,
            scm.doGenerateSubmoduleConfigurations,
            scm.submoduleCfg,
            scm.browser,
            scm.gitTool,
            scm.extensions
        )

        item.definition = new CpsScmFlowDefinition(newScm, definition.scriptPath)
        item.save()
        updated << "[${viewName}] ${item.name}  ${oldUrls} -> ${newUrl} (cred: ${newCredential})"
    }
}

println "=== Updated (${updated.size()}) ==="
updated.each { println "  OK   ${it}" }

println "\n=== Skipped (${skipped.size()}) ==="
skipped.each { println "  SKIP ${it}" }

if (errors) {
    println "\n=== Errors (${errors.size()}) ==="
    errors.each { println "  ERR  ${it}" }
}
