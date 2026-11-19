import path from 'path';

// Parallel workers must not observe or delete each other's downloaded artifacts.
export const downloadDirectory = (() => path.join(process.cwd(), 'downloads', process.env.WDIO_WORKER_ID || ''))();

// designer account to publish dossiers to test users
export const designerCredentials = {
    username: 'designer1',
    password: '',
};

export const customCredentials = (customSuffix, pwd) => {
    try {
        return {
            credentials: {
                username: `${browsers.params.credentials.username}${customSuffix}`,
                password: pwd ? pwd : '',
            },
        };
    } catch (e) {
        return {};
    }
};

export const browserWindow = {
    width: 1600,
    height: 1200,
};
