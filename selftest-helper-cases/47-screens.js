// Made-up case for check-helpers.sh. The screenshot core walks a screens
// module at both sizes: a screen with no `sizes` is shot at each, one with
// `sizes: ['phone']` only at phone size (its run skipped at desktop), and the
// file numbers keep each screen's place in the list. A `sizes` naming an
// unknown size is refused before anything starts.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { launch } = require('../selftest-lib/browser');
const { main } = require('../lib/screens');
const assert = require('../lib/assert');

const PAGE = pathToFileURL(path.join(__dirname, '..', 'selftest-lib', 'page', 'index.html')).href;

async function run(moduleSource) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-screens-'));
    const mod = path.join(dir, 'screens-module.js');
    fs.writeFileSync(mod, 'module.exports = ' + moduleSource + ';\n');
    const out = path.join(dir, 'out');
    const widths = [];
    global.screensSelftestWidths = widths;
    process.argv = [process.argv[0], 'screens.js', out, mod];
    let error;
    try {
        await main({ start: async () => ({ url: PAGE, stop: async () => {} }), launch });
    } catch (e) {
        error = e;
    }
    const files = fs.existsSync(out) ? fs.readdirSync(out).sort() : [];
    fs.rmSync(dir, { recursive: true, force: true });
    return { files, widths, error };
}

(async () => {
    const ok = await run(`{ screens: [
        { name: 'all' },
        { name: 'phoneonly', sizes: ['phone'], run: async (page) => {
            global.screensSelftestWidths.push((await page.viewport()).width);
        } },
        { name: 'last' },
    ] }`);
    assert.ok(!ok.error, 'the walk failed: ' + (ok.error && ok.error.message));
    assert.eq(ok.files.join(' '),
        '01-all-desktop.png 01-all-phone.png 02-phoneonly-phone.png 03-last-desktop.png 03-last-phone.png',
        'a phone-only screen is shot at phone size only, and the numbers keep each screen\'s place');
    assert.eq(ok.widths.join(' '), '390', 'a phone-only screen\'s run runs at phone size only');

    for (const sizesSource of [`['tablet']`, `['constructor']`, `[['phone']]`, `''`]) {
        const bad = await run(`{ screens: [{ name: 'x', sizes: ${sizesSource} }] }`);
        assert.ok(bad.error && /screen x: sizes must be an array of phone, desktop/.test(bad.error.message),
            `sizes ${sizesSource} is refused: ` + (bad.error && bad.error.message));
        assert.eq(bad.files.length, 0, 'a refused module writes no shots');
    }
    console.log('screens core honours per-screen sizes');
})().catch((e) => { console.error(e); process.exit(1); });
