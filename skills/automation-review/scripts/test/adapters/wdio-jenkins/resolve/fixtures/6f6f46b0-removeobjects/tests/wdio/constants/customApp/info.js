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

export function getRemoveObjectsCustomAppBody({ name, dropZoneRemoveFromReportByDefault }) {
    return {
        ...customApp.getCustomAppBody({ version: 'v5', name }),
        reportSettings: { dropZoneRemoveFromReportByDefault },
    };
}

export function removeAllObjects({ name }) {
    return { name };
}
