// Made-up case for check-helpers.sh (TEST_SLOT_CHROME=1): the assert helpers
// throw with their messages, and the fake clock pins the page's date, keeps it
// ticking, jumps on advanceClock and gives local-day helpers.
const assert = require('../lib/assert');
const { setNow, advanceClock, daysAgo, localDate } = require('../lib/clock');
const { launch } = require('../selftest-lib/browser');
const { pathToFileURL } = require('url');
const path = require('path');

function throws(fn, re, msg) {
    let err = null;
    try { fn(); } catch (e) { err = e; }
    if (!err || !re.test(err.message)) throw new Error(`${msg}: got ${err && err.message}`);
}

(async () => {
    assert.eq({ a: [1] }, { a: [1] }, 'equal values pass');
    throws(() => assert.eq(1, 2, 'one is not two'), /^one is not two\n  expected: 2\n  actual:   1$/, 'eq reports expected and actual');
    assert.ok(true);
    throws(() => assert.ok(0, 'zero'), /^zero$/, 'ok throws its message');
    assert.contains('hello world', 'lo w');
    throws(() => assert.contains('abc', 'z', 'no z'), /^no z\n  expected to contain: "z"/, 'contains reports the needle');

    const browser = await launch();
    try {
        const page = await browser.newPage();
        await setNow(page, '2026-11-23T20:00:00-07:00');
        await page.goto(pathToFileURL(path.join(__dirname, '..', 'selftest-lib', 'page', 'index.html')).href);
        const start = await page.evaluate(() => Date.now());
        const want = Date.parse('2026-11-23T20:00:00-07:00');
        assert.ok(start >= want && start < want + 5000, 'the page clock starts at the pinned instant: ' + (start - want));
        await advanceClock(page, 3600000);
        const later = await page.evaluate(() => Date.now());
        assert.ok(later - want >= 3600000 && later - want < 3600000 + 5000, 'advanceClock jumped the clock an hour: ' + (later - want));
        assert.eq(await page.evaluate(() => typeof new Date().getTime()), 'number', 'new Date() still builds dates');
    } finally {
        await browser.close();
    }
    let err = null;
    try { await setNow({ evaluateOnNewDocument() {} }, 'not a date'); } catch (e) { err = e; }
    assert.ok(err && err.message === 'setNow: not a date: not a date', 'setNow refuses a bad date');

    // The zone is Pacific/Auckland (createBrowser set TZ), where the instant
    // 2026-11-23T20:00-07:00 is already the 24th at 15:00.
    const iso = daysAgo('2026-11-23T20:00:00-07:00', 2);
    assert.eq(localDate(iso), '2026-11-22', 'daysAgo and localDate count local calendar days');
    assert.eq(iso.slice(0, 10), '2026-11-21', 'the UTC date of that stamp is a day behind, which is why localDate exists');
    console.log('assert and clock ok');
})().catch((e) => { console.error(e); process.exit(1); });
