// What the self-test's Chrome cases need from an app's browser helper, in the
// few lines it takes: connect to the slot's Chrome (TEST_CHROME_WS) and work in
// a browser context of its own, like an app's launch() does.
const puppeteer = require('puppeteer-core');

async function launch() {
    const shared = await puppeteer.connect({ browserWSEndpoint: process.env.TEST_CHROME_WS });
    const context = await shared.createBrowserContext();
    const closeContext = context.close.bind(context);
    context.close = async () => {
        try { await closeContext(); } finally { await shared.disconnect(); }
    };
    return context;
}

module.exports = { launch };
