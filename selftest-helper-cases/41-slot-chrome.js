// Made-up case for check-helpers.sh (TEST_SLOT_CHROME=1). Under the runner,
// launch() joins the slot's Chrome in a context of its own and close() leaves
// the Chrome running; the page still gets the app's zone and script.
const puppeteer = require('puppeteer-core');
const { launch } = require('../selftest-lib/browser');
const assert = require('../lib/assert');
const { pathToFileURL } = require('url');
const path = require('path');

(async () => {
    assert.ok(process.env.TEST_CHROME_WS, 'run this case under the runner with TEST_SLOT_CHROME=1');
    const browser = await launch();
    try {
        assert.eq(typeof browser.process, 'undefined', 'launch() started its own Chrome instead of joining the slot Chrome');
        const page = await browser.newPage();
        await page.goto(pathToFileURL(path.join(__dirname, '..', 'selftest-lib', 'page', 'index.html')).href);
        assert.eq(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), 'Pacific/Auckland',
            'the page runs in the app time zone');
        assert.eq(await page.evaluate(() => window.injectedByApp), 'yes', "the app's onNewPage script ran in the page");
    } finally {
        await browser.close();
    }
    const again = await puppeteer.connect({ browserWSEndpoint: process.env.TEST_CHROME_WS });
    await again.disconnect();
    console.log('joined the slot Chrome and left it running');
})().catch((e) => { console.error(e); process.exit(1); });
