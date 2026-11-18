import BasePage from '../base/BasePage.js';

export default class LibraryPage extends BasePage {
    async openDossierByUrl(url, handleError = true) {
        await browser.url(url);
        allureReporter.addStep(`openDashboardByUrl ${url}`);
        if (handleError) {
            await this.handleError();
            await this.dismissMissingFontPopup();
        }
    }

    async openDossierById({ projectId, dossierId, applicationId = null }, handleError = true) {
        let url;
        if (applicationId) {
            url = new URL(`app/config/${applicationId}/${projectId}/${dossierId}`, browser.options.baseUrl);
        } else {
            url = new URL(`app/${projectId}/${dossierId}`, browser.options.baseUrl);
        }
        await this.openDossierByUrl(url.toString(), handleError);
    }

    async editDossierByUrl({ projectId, dossierId, applicationId = null }, handleError = true) {
        const url = applicationId
            ? new URL(`app/config/${applicationId}/${projectId}/${dossierId}/edit`, browser.options.baseUrl)
            : new URL(`app/${projectId}/${dossierId}/edit`, browser.options.baseUrl);
        await this.openDossierByUrl(url.toString(), handleError);
        await this.loadingDialog.waitLoadingDataPopUpIsNotDisplayed();
    }

    async createNewReportByUrl({ projectId = 'B628A31F11E7BD953EAE0080EF0583BD' }, handleError = true) {
        const url = new URL(
            `app/${projectId}/05B202B9999F4C1AB960DA6208CADF3D/K53--K46/edit?isNew=true&continue`,
            browser.options.baseUrl
        );
        await this.openDossierByUrl(url.toString(), handleError);
        await this.loadingDialog.waitForObjectBrowserContainerLoadingIsNotDisplayed();
        await this.handleError();
    }

    async openUrl(
        projectID,
        documentID,
        libraryUrl = browser.options.baseUrl,
        handleError = true,
        stepLabel = 'openDashboardByUrl'
    ) {
        const url = new URL(`app/${projectID}/${documentID}`, libraryUrl);
        allureReporter.addStep(`${stepLabel} ${url}`);
        await browser.url(url.toString(), this.DEFAULT_LOADING_TIMEOUT);
        if (handleError) {
            await this.handleError();
        }
    }

    async editReportByUrl({ projectId, dossierId }, handleError = true) {
        const url = new URL(`app/${projectId}/${dossierId}/edit`, browser.options.baseUrl);
        await this.openDossierByUrl(url.toString(), handleError);
        await this.loadingDialog.waitForObjectBrowserContainerLoadingIsNotDisplayed();
        await this.loadingDialog.waitForReportLoadingIsNotDisplayed();
        await this.handleError();
    }

    async editReportByUrlRetryingTransientError(target, attempts = 2) {
        for (let attempt = 1; attempt <= attempts; attempt++) {
            await this.editReportByUrl(target); // handleError dismisses the dialog, which leaves the editor
            if ((await browser.getUrl()).includes(target.dossierId)) return;
        }
        throw new Error(`Report editor ${target.dossierId} kept failing to open after ${attempts} attempts`);
    }

    async openReportByUrl({ projectId, documentId, prompt = false, noWait = false }) {
        await this.openUrl(projectId, documentId, browser.options.baseUrl, !noWait, 'openReportByUrl');
        if (noWait) {
            return;
        }
        if (!prompt) {
            await this.loadingDialog.waitForReportLoadingIsNotDisplayed();
        } else {
            await this.promptEditor.waitForEditor();
        }
    }
}
