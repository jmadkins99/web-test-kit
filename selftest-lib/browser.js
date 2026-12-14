// An app's browser helper, in the few lines it takes: the kit's createBrowser
// with this made-up app's settings (a time zone, a script injected into every
// page, and a shell element other than the default).
const { createBrowser } = require('../lib/browser');

const helpers = createBrowser({
    timeZone: 'Pacific/Auckland',
    shellSelector: '.bottom-nav',
    onNewPage: async (page) => {
        await page.evaluateOnNewDocument(() => { window.injectedByApp = 'yes'; });
    },
});

module.exports = helpers;
