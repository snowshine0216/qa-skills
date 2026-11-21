/**
 * Parse baseUrl to be compatible with API syntax
 * @param {string} baseUrl baseUrl
 * @returns {string} parsed URL
 */
export default function urlParser(baseUrl) {
    let newUrl = baseUrl;

    // Find the position of the '?' character, which starts the query string
    const paramPos = baseUrl.indexOf('?');

    if (paramPos !== -1) {
        // If a query string exists, remove it from the URL
        newUrl = baseUrl.substring(0, paramPos);
    }

    // Find the position of the '#' character, which starts the fragment identifier
    const hashPos = newUrl.indexOf('#');

    if (hashPos !== -1) {
        // If a fragment identifier exists, remove it from the URL
        newUrl = newUrl.substring(0, hashPos);
    }

    const customAppPos = newUrl.indexOf('app/config/');
    if (customAppPos !== -1) {
        // If the URL contains a custom Application Identifier, remove it from the URL
        newUrl = newUrl.substring(0, customAppPos);
    }

    if (!newUrl.endsWith('/')) {
        // If the URL does not end with a '/', add one
        newUrl = newUrl + '/';
    }

    return newUrl;
}
