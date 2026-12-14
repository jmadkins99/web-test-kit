// Puppeteer helpers shared by the web apps' cases: launching or joining a
// Chrome, pinning its time zone, logging page errors, and the waits and taps a
// case builds on. What differs per app (its time zone, scripts to inject into
// every page, the element that marks the app shell) comes in through
// createBrowser; the rest is the same for every app.

const puppeteer = require('puppeteer-core');
const { launchChrome: kitLaunchChrome } = require('./chrome');

// createBrowser({ timeZone, onNewPage, shellSelector }) returns the helpers
// that depend on the app's settings.
//
//   timeZone       Every page runs in this zone, whatever the machine's, so a
//                  case sees the same local date and hour everywhere. Also set
//                  as the Node process's TZ, so fixtures built from `new Date()`
//                  agree with the page, and as TZ in Chrome's launch
//                  environment, which closes the first-script race of a popup
//                  that the CDP override cannot win. Pick a zone without DST.
//   onNewPage      async (page) => {} run on every page the harness opens, after
//                  the zone is pinned: the app's CDN shim, scripts it wants in
//                  every page (page.evaluateOnNewDocument), and so on.
//   shellSelector  What resizeTo waits on: the element that sits on the
//                  viewport's bottom edge once the app has re-fit. Default
//                  '.bottom-nav'.
//
// Returns { launch, launchChrome, resizeTo, TIME_ZONE }.
function createBrowser({ timeZone, onNewPage, shellSelector = '.bottom-nav' } = {}) {
    if (timeZone) process.env.TZ = timeZone;

    async function pinTimeZone(page) {
        if (!timeZone) return;
        const cdp = await page.createCDPSession();
        await cdp.send('Emulation.setTimezoneOverride', { timezoneId: timeZone });
    }

    // One Chrome, started by the kit's launchChrome (it finds Chrome; set
    // CHROME_PATH if yours is somewhere unusual) with this zone. launch() uses
    // it for a case run by hand; the runner's slot-chrome.js calls
    // lib/chrome directly.
    const launchChrome = (userDataDir) => kitLaunchChrome(userDataDir, timeZone);

    // What a case gets from launch(): something with newPage() and close().
    //
    // Under the runner, TEST_CHROME_WS names the slot's long-lived Chrome. A
    // Chrome exit costs 2.6 to 19.5 s on Windows, a fresh browser context 0.03
    // to 0.3 s, so the runner keeps one Chrome per job slot for the whole run
    // and each case connects to it and works in a context of its own (own
    // storage, own cookies). close() then closes only that context and
    // disconnects; the Chrome lives on. Run by hand (no TEST_CHROME_WS),
    // launch() starts a Chrome of its own and close() ends it.
    async function launch() {
        const ws = process.env.TEST_CHROME_WS;
        let browser;
        if (ws) {
            const shared = await puppeteer.connect({ browserWSEndpoint: ws });
            try {
                browser = await shared.createBrowserContext();
            } catch (err) {
                await shared.disconnect();
                throw err;
            }
            const closeContext = browser.close.bind(browser);
            browser.close = async () => {
                try { await closeContext(); } finally { await shared.disconnect(); }
            };
        } else {
            browser = await launchChrome();
        }
        // Wraps browser.newPage() so each page opened through it is pinned to
        // the zone when timeZone is set and passed to onNewPage when it is
        // given. Pages made any other way skip both.
        const newPage = browser.newPage.bind(browser);
        browser.newPage = async (...args) => {
            const page = await newPage(...args);
            await pinTimeZone(page);
            if (onNewPage) await onNewPage(page);
            return page;
        };
        // Tabs the app opens itself (window.open, target=_blank) never pass
        // through newPage, so pin them as they appear. Best effort: unlike
        // newPage this cannot finish before the new tab's first script, so a
        // case that depends on a popup's time zone should open it with newPage.
        browser.on('targetcreated', async (target) => {
            if (target.type() !== 'page') return;
            try { await pinTimeZone(await target.page()); } catch (_) {}
        });
        return browser;
    }

    // Resizes the page to width x height and returns once the app has re-fit
    // to it. `page.setViewport` returns before an app that sizes its shell from
    // the visualViewport `resize` event hears about the new size, so a
    // measurement taken straight after can read the old layout. Done when the layout viewport has the new screen's shape and the
    // shell element sits on its bottom edge. The layout viewport is not the
    // requested size on a phone with a zoomed layout, which is why the shape is
    // compared and not width and height. Keeps the rest of the viewport (scale
    // factor, mobile and touch flags). Needs the app mounted: it times out
    // if no element matches shellSelector.
    async function resizeTo(page, width, height) {
        await page.setViewport({ ...page.viewport(), width, height });
        await waitFor(page, `the shell to fit a ${width}x${height} screen`, (sel, w, h) => {
            const shell = document.querySelector(sel);
            return !!shell && Math.abs(window.innerHeight / window.innerWidth - h / w) < 0.01 &&
                Math.abs(shell.getBoundingClientRect().bottom - window.innerHeight) < 2;
        }, shellSelector, width, height);
    }

    return { launch, launchChrome, resizeTo, TIME_ZONE: timeZone };
}

// Collects page-side errors (uncaught exceptions and console.error calls) into
// the returned array, so a case can assert it is empty.
//
// Chrome reports a generic "Failed to load resource: 404" console error for
// every 404, with no URL in the message. To filter the harmless favicon
// 404, we also watch the network layer and ignore any 404 console error
// that lines up (timing-wise) with a favicon.ico request failure.
function attachConsole(page) {
    const errors = [];
    let faviconFailed = false;

    page.on('pageerror', err => errors.push(`[pageerror] ${err.message}`));
    page.on('response', resp => {
        if (resp.status() === 404 && resp.url().endsWith('/favicon.ico')) {
            faviconFailed = true;
        }
    });
    page.on('console', msg => {
        if (msg.type() !== 'error') return;
        const text = msg.text();
        // Swallow the matching favicon 404 console error.
        if (faviconFailed && /Failed to load resource.*404/i.test(text)) {
            faviconFailed = false;
            return;
        }
        errors.push(`[console.error] ${text}`);
    });
    return errors;
}

// Wait for something to become true in the page, instead of sleeping a fixed
// amount and hoping.
//
// A fixed sleep is a bet on how fast the machine is. Too short and the case
// fails spuriously; too long and every run pays for the worst case forever.
// Both halves of that bet get worse when the runner runs several cases at
// once, because the machine is busier exactly when a case is waiting.
//
// `label` is not decoration: when this throws, it is the only thing that says
// what the test was waiting for. "timed out waiting for the coach-code config
// to be written" is a bug report; "waitForFunction timed out" is a puzzle.
async function waitFor(page, label, fn, ...args) {
    try {
        await page.waitForFunction(fn, { timeout: 20000, polling: 50 }, ...args);
    } catch (err) {
        throw new Error(`timed out after 20s waiting for ${label}`);
    }
}

// A real tap: waits for the element, scrolls it to the middle of the screen
// and clicks its center through the browser's input pipeline, so hit-testing
// applies and an overlay covering it eats the tap, as it would for a thumb.
// Prefer it to `el.click()` inside page.evaluate, which skips hit-testing. To
// wait for a condition, use waitFor above, which polls rather than sleeping.
//
// Most buttons in an app have no id, so `text` narrows the selector's matches
// by label: a string must equal the trimmed textContent ('Edit' does not match
// 'Edit Plan'), a RegExp is tested against it, and the first match is tapped.
// Without `text` the selector goes to Puppeteer as it is, so its own selector
// syntax (`::-p-text(...)`, `aria/...`) still works; with it, the selector must
// be plain CSS.
//
// A button only the case can pick out, such as the arrow in one named row,
// can be passed as an ElementHandle instead of a selector (from
// page.evaluateHandle); it is tapped as it is, with no waiting.
async function tap(page, selector, { text, timeout = 20000 } = {}) {
    let el;
    if (typeof selector !== 'string') {
        el = selector && selector.asElement && selector.asElement();
        if (!el) throw new Error('tap: expected a selector or an ElementHandle, got ' + selector);
    } else {
        el = await findTapTarget(page, selector, text, timeout);
    }
    await el.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await el.click();
}

async function findTapTarget(page, selector, text, timeout) {
    const label = selector +
        (text === undefined ? '' : ` with text ${text instanceof RegExp ? text : JSON.stringify(text)}`);
    // A RegExp cannot cross into the page, so it goes as source and flags.
    const want = text instanceof RegExp ? { re: text.source, flags: text.flags }
        : text === undefined ? null : { eq: String(text) };
    try {
        if (!want) return await page.waitForSelector(selector, { timeout });
        const handle = await page.waitForFunction((sel, want) => {
            const re = want.re !== undefined && new RegExp(want.re, want.flags);
            return Array.from(document.querySelectorAll(sel)).find((e) => {
                const t = e.textContent.trim();
                if (!re) return t === want.eq;
                re.lastIndex = 0; // g and y make test() resume where the last element left off
                return re.test(t);
            }) || false;
        }, { timeout, polling: 50 }, selector, want);
        return handle.asElement();
    } catch (err) {
        throw new Error(`timed out after ${timeout / 1000}s waiting for ${label} to exist`);
    }
}

// Wait until the page's own clock reads `ms` or later (epoch ms, what Date.now()
// returns in the page). For a case whose subject is elapsed time, such as two
// stamps a known gap apart or a timer that must have had its chance to fire,
// this is the condition a fixed sleep stood in for. It reads the clock the app
// stamps with, so a gap asserted between two page timestamps really is there.
async function waitForPageTime(page, label, ms) {
    if (!Number.isFinite(ms)) throw new Error(`waitForPageTime: no valid instant to wait for (${label}): ${ms}`);
    await waitFor(page, label, (t) => Date.now() >= t, ms);
}

module.exports = { createBrowser, attachConsole, waitFor, tap, waitForPageTime };
