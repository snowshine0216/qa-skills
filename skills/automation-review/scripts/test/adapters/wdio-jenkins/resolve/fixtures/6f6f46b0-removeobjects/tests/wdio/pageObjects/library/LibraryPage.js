import BasePage from '../base/BasePage.js';

export default class LibraryPage extends BasePage {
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

    async editReportByUrl({ projectId, dossierId }, handleError = true) {
        const url = new URL(`app/${projectId}/${dossierId}/edit`, browser.options.baseUrl);
        await this.openDossierByUrl(url.toString(), handleError);
        await this.handleError();
    }
}
