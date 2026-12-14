// Made-up case for check-helpers.sh (TEST_SLOT_CHROME=1): the page helpers
// against a small served page: waitFor, tap (text matching), waitForPageTime,
// resizeTo and attachConsole.
const { launch, resizeTo } = require('../selftest-lib/browser');
const { attachConsole, waitFor, tap, waitForPageTime } = require('../lib/browser');
const { start } = require('../lib/server');
const assert = require('../lib/assert');
const path = require('path');

async function rejects(p, re, msg) {
    let err = null;
    try { await p; } catch (e) { err = e; }
    assert.ok(err && re.test(err.message), `${msg}: got ${err && err.message}`);
}

(async () => {
    const server = await start({ root: path.join(__dirname, '..', 'selftest-lib', 'page') });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/');

        await waitFor(page, 'the page to be ready', () => window.ready === true);
        await rejects(waitFor(page, 'a thing that never happens', () => false), /^timed out after 20s waiting for a thing that never happens$/,
            'waitFor names what it waited for');

        await tap(page, '.plain', { text: 'Edit' });
        assert.eq(await page.evaluate(() => window.tapped), 'Edit', 'a string text matches the whole label, not "Edit Plan"');
        await tap(page, '.plain', { text: /Plan$/ });
        assert.eq(await page.evaluate(() => window.tapped), 'Edit Plan', 'a RegExp text is tested against the label');
        await rejects(tap(page, '.plain', { text: 'Nope', timeout: 300 }), /timed out after 0.3s waiting for \.plain with text "Nope" to exist/,
            'tap names the selector and text it could not find');

        const t = await page.evaluate(() => Date.now());
        await waitForPageTime(page, 'the page clock to move on', t + 200);
        assert.ok(await page.evaluate((t) => Date.now() >= t + 200, t), 'waitForPageTime returned before the page clock got there');
        await rejects(waitForPageTime(page, 'bad', NaN), /no valid instant/, 'waitForPageTime refuses a non-number');

        await resizeTo(page, 390, 700);
        assert.eq(await page.evaluate(() => [window.innerWidth, window.innerHeight]), [390, 700], 'resizeTo resized the page');

        await page.evaluate(() => { console.error('boom'); });
        await page.goto(server.url + '/favicon.ico').catch(() => {});
        await page.goto(server.url + '/');
        await waitFor(page, 'the page to be ready again', () => window.ready === true);
        assert.ok(errors.some((e) => e === '[console.error] boom'), 'attachConsole recorded the console error: ' + JSON.stringify(errors));
        assert.ok(!errors.some((e) => /404/.test(e)), 'attachConsole ignored the favicon 404: ' + JSON.stringify(errors));
        console.log('page helpers ok');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((e) => { console.error(e); process.exit(1); });
