// (#4) Permanently relax the DirectoryBrowserSupport CSP so HTML reports / workspace
// artifacts render (scripts + same-origin). This replaces the manual Script Console
// command you ran after every restart — init.groovy.d runs automatically on each boot.
//
// Host path (bind mount):  /usr/local/jenkins_home/init.groovy.d/set-csp.groovy
// In-container path:        /var/jenkins_home/init.groovy.d/set-csp.groovy
// Must be readable by the jenkins user:  sudo chown -R 1000:1000 /usr/local/jenkins_home/init.groovy.d

System.setProperty("hudson.model.DirectoryBrowserSupport.CSP", "sandbox allow-scripts allow-same-origin;")

println("--> init.groovy.d: DirectoryBrowserSupport.CSP = " +
        System.getProperty("hudson.model.DirectoryBrowserSupport.CSP"))
