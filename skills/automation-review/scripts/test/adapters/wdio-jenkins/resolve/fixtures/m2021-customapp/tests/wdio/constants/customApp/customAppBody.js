import _ from 'lodash';

export function randomString(length) {
    length = length || 32;
    var t = 'ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678',
        a = t.length,
        n = '';
    for (let i = 0; i < length; i++) {
        n += t.charAt(Math.floor(Math.random() * a));
    }
    return n;
}

//v1, 21.12, original custom app
export let customizedItems2112 = {
    my_content: true,
    subscriptions: true,
    new_dossier: true,
    edit_dossier: true,
};

//v2, 22.12, add customized email
export function getEmailBody({ enabled, hostPortal, emailAddress }) {
    let emailBody = {
        emailSettings: {
            enabled,
            hostPortal,
            sender: {
                address: emailAddress,
                displayName: 'MicroStrategy Library',
            },
        },
    };
    return emailBody;
}

//v3, 23.06, add some granular control
export let customizedItems2306 = {
    my_content: true,
    subscriptions: true,
    create_new_content_dossier: true,
    create_new_content_report: true,
    hide_filter_summary: false,
};

//v3, 23.06, granular control, customize help and legal link
export let customizedItemProperties2306 = {
    web_account_panel_help: {
        link_name: 'Help',
        address: '',
    },
};

export function getCustomizedItems(version) {
    let customizedItems;
    if (version === 'v1' || version === 'v2') {
        customizedItems = _.cloneDeep(customizedItems2112);
    } else if (version === 'v3') {
        customizedItems = _.cloneDeep(customizedItems2306);
    } else {
        console.log('Error: correct version is required in getCustomizedItems');
    }
    return customizedItems;
}

export function getCustomAppBody({
    version,
    name,
    toolbarMode = 0,
    dossierMode = 0,
    url = '',
    iconsHomeLibrary = ['sidebars', 'sort_and_filter', 'search', 'notifications', 'multi_select', 'options'],
    sidebarsHomeLibrary = ['all', 'favorites', 'recents', 'default_groups', 'my_groups', 'options'],
    iconsHomeDocument = ['table_of_contents', 'bookmarks', 'reset', 'filters', 'comments', 'share', 'notifications', 'options'],
    enabled = false,
    hostPortal = '',
    emailAddress = 'qa@example.com',
    customizedItems,
    customizedItemProperties,
}) {
    let originalCustomAppBody = {
        name: name + '_' + randomString(6),
        description: '',
        platforms: ['mobile', 'web', 'desktop'],
        homeScreen: {
            mode: dossierMode,
            homeLibrary: {
                icons: iconsHomeLibrary,
                sidebars: sidebarsHomeLibrary,
                toolbarMode,
            },
            homeDocument: {
                url,
                icons: iconsHomeDocument,
                toolbarMode,
            },
        },
    };
    let customAppBody, emailBody;
    if (version === 'v1') {
        originalCustomAppBody.homeScreen.homeLibrary.customizedItems = customizedItems || _.cloneDeep(customizedItems2112);
        customAppBody = originalCustomAppBody;
    } else {
        emailBody = getEmailBody({ enabled, hostPortal, emailAddress });
        if (version === 'v3') {
            originalCustomAppBody.homeScreen.homeLibrary.customizedItems = customizedItems || _.cloneDeep(customizedItems2306);
            originalCustomAppBody.homeScreen.homeLibrary.customizedItemProperties =
                customizedItemProperties || _.cloneDeep(customizedItemProperties2306);
        } else {
            console.log('Error: correct version is required in getCustomAppBody');
        }
        customAppBody = Object.assign(originalCustomAppBody, emailBody);
    }
    return customAppBody;
}
