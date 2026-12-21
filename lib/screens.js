// The kit's screenshot core. Walks a list of screens and writes a PNG of each
// at phone (390x844, mobile, touch, DPR 2) and desktop (1280x900) sizes, or only at
// the sizes a screen names. An app's own
// thin tests/tools/screens.js calls main(app) with the hook below; the hook is where
// the app serves itself, launches Chrome and seeds its own state.
//
//   main({
//     start(),            // async -> { url, stop() }: serve the app, url is the page to open
//     launch(),           // async -> a puppeteer browser
//     checkPage(page),    // optional: throw when the page is not a safe one to seed
//     seed(page, seed),   // optional async: set up the app's state as the app sees fit, called on every
//                         // size with the spec's `seed` (undefined when the spec has none)
//     waitForApp(page),   // optional async: wait until the app has rendered
//     helpers,            // optional object: passed to a screens module that is a function,
//                         // beside `pause`, and to each screen's run(page, h) beside the kit's own
//   })
//
// Usage of the app's script: node <script> <out-dir> <screens-module>. The
// screens module is a CommonJS file exporting the spec, or a function that
// receives { ...helpers, pause } and returns it:
//
//   { seed: <anything the app's seed() takes>,
//     screens: [ { name }, { name, sizes: ['phone'], run: async (page, h) => { ... } } ] }
//
// A screen's optional `sizes` names the sizes it is shot at (all of them when
// absent); at any other size it is skipped, run and all.
//
// Screens run in order on one page per size, so a step builds on the last. In
// `run`, `h` is { pause, clickText, reload, ...helpers }. Files are
// `NN-<name>-<size>.png`; each path is printed. The server and Chrome are
// stopped in a `finally`, even when a screen throws.

const fs = require('fs');
const path = require('path');

const SIZES = {
    phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    desktop: { width: 1280, height: 900, deviceScaleFactor: 1 },
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Click the first element matching `sel` whose text contains `text`.
// Throws when there is none, so a wrong step fails the run.
async function clickText(page, sel, text) {
    const ok = await page.evaluate((s, t) => {
        const el = Array.from(document.querySelectorAll(s)).find((b) => b.textContent.includes(t));
        if (el) el.click();
        return !!el;
    }, sel, text);
    if (!ok) throw new Error(`no ${sel} with text "${text}"`);
    await pause(600);
}

async function walk(app, url, spec, size, outDir) {
    const reload = async (page) => {
        await page.reload({ waitUntil: 'networkidle0' });
        if (app.waitForApp) await app.waitForApp(page);
        await pause(400);
    };
    const page = await app.browser.newPage();
    try {
        await page.setViewport(SIZES[size]);
        await page.goto(url, { waitUntil: 'networkidle0' });
        if (app.checkPage) await app.checkPage(page);
        if (app.seed) {
            await app.seed(page, spec.seed);
            await reload(page);
        }
        const h = { ...app.helpers, pause, clickText, reload: () => reload(page) };
        let n = 0;
        for (const screen of spec.screens) {
            ++n;
            if (screen.sizes && !screen.sizes.includes(size)) continue;
            if (screen.run) await screen.run(page, h);
            await pause(400);
            const file = path.join(outDir, `${String(n).padStart(2, '0')}-${screen.name}-${size}.png`);
            await page.screenshot({ path: file });
            console.log('shot', file);
        }
    } finally {
        await page.close().catch(() => {});
    }
}

async function main(app) {
    const [outArg, modArg] = process.argv.slice(2);
    if (!modArg || !outArg) throw new Error('usage: node screens.js <out-dir> <screens-module>');
    let spec = require(path.resolve(modArg));
    if (typeof spec === 'function') spec = spec({ ...app.helpers, pause });
    if (!Array.isArray(spec.screens) || !spec.screens.length) throw new Error('screens module needs a non-empty `screens` array');
    for (const screen of spec.screens) {
        if ('sizes' in screen && !(Array.isArray(screen.sizes) && screen.sizes.every((size) => typeof size === 'string' && Object.hasOwn(SIZES, size)))) {
            throw new Error(`screen ${screen.name}: sizes must be an array of ${Object.keys(SIZES).join(', ')}`);
        }
    }
    const outDir = path.resolve(outArg);
    fs.mkdirSync(outDir, { recursive: true });

    let server;
    try {
        server = await app.start();
        app.browser = await app.launch();
        for (const size of Object.keys(SIZES)) {
            await walk(app, server.url, spec, size, outDir);
        }
    } finally {
        if (app.browser) await app.browser.close().catch(() => {});
        if (server) await server.stop();
    }
}

module.exports = { main, pause, clickText, SIZES };
