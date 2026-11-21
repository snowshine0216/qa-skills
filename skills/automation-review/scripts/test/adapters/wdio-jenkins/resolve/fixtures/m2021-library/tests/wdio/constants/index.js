export const browserWindow = {
    width: 1600,
    height: 1200,
};

export const customCredentials = (customSuffix, pwd) => {
    try {
        return {
            credentials: {
                username: `${browsers.params.credentials.username}${customSuffix}`,
                password: pwd ? pwd : '***',
            },
        };
    } catch (err) {
        throw new Error(`customCredentials(): Tester account credentials are required.`, err);
    }
};

// Synthetic (F1h tests): a helper with more than a single return is not evaluated.
export const branchyCredentials = (suffix) => {
    if (suffix) {
        return { credentials: { username: `u${suffix}`, password: '***' } };
    }
    return { credentials: { username: 'u', password: '***' } };
};
