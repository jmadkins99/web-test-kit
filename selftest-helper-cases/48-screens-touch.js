// Made-up case for check-helpers.sh. The screenshot core's phone size emulates
// touch, so a page shot at phone size matches (pointer: coarse); at desktop
// size it does not.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { launch } = require('../selftest-lib/browser');
const { main } = require('../lib/screens');
const assert = require('../lib/assert');

const PAGE = pathToFileURL(path.join(__dirname, '..', 'selftest-lib', 'page', 'index.html')).href;

(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-touch-'));
    const mod = path.join(dir, 'screens-module.js');
    fs.writeFileSync(mod, `module.exports = { screens: [{ name: 'touch', run: async (page) => {
        global.touchSelftest[(await page.viewport()).width] =
            await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    } }] };\n`);
    global.touchSelftest = {};
    process.argv = [process.argv[0], 'screens.js', path.join(dir, 'out'), mod];
    await main({ start: async () => ({ url: PAGE, stop: async () => {} }), launch });
    const seen = global.touchSelftest;
    fs.rmSync(dir, { recursive: true, force: true });
    assert.eq(seen[390], true, 'a phone-size shot matches (pointer: coarse)');
    assert.eq(seen[1280], false, 'a desktop-size shot does not match (pointer: coarse)');
    console.log('screens core emulates touch at phone size only');
})().catch((e) => { console.error(e); process.exit(1); });
