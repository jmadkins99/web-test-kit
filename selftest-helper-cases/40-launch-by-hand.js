// Made-up case for check-helpers.sh. A case run by hand (no TEST_CHROME_WS)
// launches a Chrome of its own: it has a process, in the app's time zone, and
// pages get the app's injected script. Deleting TEST_CHROME_WS here makes it
// the by-hand path even when the runner gives the case a slot Chrome.
delete process.env.TEST_CHROME_WS;
const { launch, TIME_ZONE } = require('../selftest-lib/browser');
const assert = require('../lib/assert');
const { pathToFileURL } = require('url');
const path = require('path');

(async () => {
    const browser = await launch();
    try {
        assert.ok(browser.process(), 'launch() with no TEST_CHROME_WS did not start a Chrome of its own');
        assert.eq(process.env.TZ, TIME_ZONE, 'the Node process TZ is the app time zone');
        const page = await browser.newPage();
        await page.goto(pathToFileURL(path.join(__dirname, '..', 'selftest-lib', 'page', 'index.html')).href);
        assert.eq(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), 'Pacific/Auckland',
            'the page runs in the app time zone');
        assert.eq(await page.evaluate(() => window.injectedByApp), 'yes', "the app's onNewPage script ran in the page");
        console.log('launched its own Chrome');
    } finally {
        await browser.close().catch(() => {});
    }
})().catch((e) => { console.error(e); process.exit(1); });
