import _ from 'lodash';
import * as customApp from './customAppBody.js';

export const appUser = {
    credentials: {
        username: 'app',
        password: '***',
    },
};

export const mstrUser = {
    id: '86A002474C1A18F1F92F2B8150A43741',
    credentials: {
        username: 'mstr1',
        password: '***',
    },
};

export const dossierWithPSfilterLink = {
    id: '178DCBD847C2F4FD029DE69A220ACB66',
    name: 'Dossier with PS + filter + link',
    project: {
        id: 'B7CA92F04B9FAE8D941C3E9B7E0CD754',
        name: 'MicroStrategy Tutorial',
    },
};

export const testedDossier = {
    id: '6EF1B9D04AE8FF34D2D23691696367FD',
    name: '1.Dossier with multi-layer links',
};

export const libraryHomeDisableRecent = customApp.getCustomAppBody({
    version: 'v1',
    name: 'autoLibraryHomeDisableRecent',
    sidebarsHomeLibrary: ['all', 'favorites', 'default_groups', 'my_groups', 'options'],
});

// -------------others-----------------------
let customizedItemsNewDossier = customApp.getCustomizedItems('v3');

customizedItemsNewDossier.create_new_content_dossier = false;
export const disableNewDossier = customApp.getCustomAppBody({
    version: 'v3',
    name: 'auto_disableNewDossier',
    customizedItems: customizedItemsNewDossier,
});

// -------------PPT adds-in (web-dossier m2021 at bfcf6335)-----------------------
export const LibraryAsHomeCustomAppObj = customApp.getCustomAppBody({
    version: 'v1',
    name: 'auto_PPT_Adds_in_test_LH',
});
