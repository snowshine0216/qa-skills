import BasePage from '../../base/BasePage.js';
import UserCommentDialog from '../../common/UserComment.js';

export default class ReportMenubar extends BasePage {
    constructor() {
        super();
        this.userCommentDialog = new UserCommentDialog();
    }

    getMenubar() {
        return $('.mstr-menubar');
    }
    getLoadingIcon() {
        return this.$(`//div[@aria-label='Loading...']//div[@class='mstr-rc-loading-dot-icon']`);
    }

    getActiveMenuDropdown() {
        return this.$('.mstrd-DropDown-content:not(.mstrd-DropDown-content--collapsed)');
    }

    /**
     * @param {string} text
     * @returns {Promise<WebdriverIO.Element>} The submenu item element with the specified text
     */
    getSubMenuItem(text) {
        return this.$(
            `//div[@class='mstrd-DropDown-content']//*[text()='${text}']//ancestor::li[contains(@class,'menuItem')]`
        );
    }

    async getDropdownMenu() {
        return await this.$(`//div[@class='mstrd-DropDown-content']`);
    }

    async clickMenuItem(menuItem) {
        let item = await this.$(`//div[contains(@class,'menu-item-name') and text()='${menuItem}']`);
        await item.click();
        return this.sleep(500); // Wait for animation to complete
    }

    async isMenuItemVisible(menuItem) {
        let item = await this.$(`//div[contains(@class,'menu-item-name') and text()='${menuItem}']`);
        return await item.isDisplayed();
    }
}
