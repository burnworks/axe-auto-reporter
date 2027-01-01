/**
 * @fileoverview Page navigation utilities for axe-auto-reporter
 */

/**
 * @typedef {Object} NavigationGuard
 * @property {(request: import('puppeteer').HTTPRequest) => void} handler - Registered "request" handler
 * @property {() => void} assertNotBlocked - Throws if a navigation has been blocked
 */

/**
 * Stops the page from navigating to URLs rejected by the policy. Every redirect
 * hop is checked before the request is sent, so blocked hosts are never contacted.
 * Only top-level navigations are checked; subresources and iframes are not.
 * @param {import('puppeteer').Page} page - Page to guard
 * @param {(url: string) => boolean} isAllowed - Policy check
 * @returns {Promise<NavigationGuard>}
 */
export const installNavigationGuard = async (page, isAllowed) => {
    let blockedUrl = null;

    // Requests can no longer be resolved once the page is closing
    const ignoreClosedPage = () => {};

    const handler = (request) => {
        if (request.isInterceptResolutionHandled()) return;

        const isTopLevel = request.isNavigationRequest() && request.frame() === page.mainFrame();
        if (isTopLevel && !isAllowed(request.url())) {
            blockedUrl ??= request.url();
            request.abort('blockedbyclient').catch(ignoreClosedPage);
            return;
        }

        request.continue().catch(ignoreClosedPage);
    };

    page.on('request', handler);
    await page.setRequestInterception(true);

    return {
        handler,
        assertNotBlocked: () => {
            if (blockedUrl) {
                throw new Error(`Navigation blocked by security policy: ${blockedUrl}`);
            }
        }
    };
};

/**
 * Returns the HTTP status of a navigation response if it is an error
 * @param {import('puppeteer').HTTPResponse|null} response - Result of page.goto()
 * @returns {number|null} Status code of 400 or above, otherwise null
 */
export const getHttpErrorStatus = (response) => {
    const status = response?.status() ?? 0;
    return status >= 400 ? status : null;
};
