import Common from '../authoring/Common.js';

export default class BasePage {
    async openCustomAppById({ id, dossier = false, check_flag = true }) {
        const url = browser.options.baseUrl.endsWith('/')
            ? new URL('app/config/' + id, browser.options.baseUrl)
            : new URL('app/config/' + id, browser.options.baseUrl + '/');
        console.log('openCustomAppById:', url.toString());
        await browser.url(url.toString(), this.DEFAULT_TIMEOUT);
        if (dossier == false) {
            await this.waitForLibraryLoading();
        }
        if (check_flag) {
            const currentUrl = await this.currentURL();
            if (!currentUrl.includes(id)) {
                throw new Error(`Failed to open app with id ${id}`);
            }
        }
    }

    async openDefaultApp() {
        const url = new URL('app', browser.options.baseUrl);
        await browser.url(url.toString(), this.DEFAULT_TIMEOUT);
        await this.waitForLibraryLoading();
    }
}
