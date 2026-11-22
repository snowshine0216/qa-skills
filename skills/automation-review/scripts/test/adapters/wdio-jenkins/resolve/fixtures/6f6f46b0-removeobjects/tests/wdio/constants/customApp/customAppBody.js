import _ from 'lodash';

export function getCustomAppBody({ version, name }) {
    return _.cloneDeep({ version, name });
}
