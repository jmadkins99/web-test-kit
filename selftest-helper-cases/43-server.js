// Made-up case for check-helpers.sh. Plain node: the static server serves
// files, answers 404 and 403, and overrides code flags (default /js/config.js,
// or the file the app names), throwing on a flag that is not there.
const http = require('http');
const path = require('path');
const { start } = require('../lib/server');
const assert = require('../lib/assert');

const ROOT = path.join(__dirname, '..', 'selftest-lib', 'app');

function get(url, rawPath) {
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        http.get({ host: u.hostname, port: u.port, path: rawPath }, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(chunks).toString('utf8') }));
        }).on('error', reject);
    });
}

(async () => {
    delete process.env.TEST_COMPILED_DIR;
    let srv = await start({ root: ROOT });
    const page = await get(srv.url, '/');
    assert.ok(page.status === 200 && page.type === 'text/html' && page.body.includes('text/babel'), 'serves index.html with its type');
    assert.eq((await get(srv.url, '/js/config.js')).body, 'const DEMO_FLAG = false;\nconst OTHER = 1;\n', 'serves config.js untouched');
    assert.eq((await get(srv.url, '/nope.js')).status, 404, 'answers 404 for a missing file');
    assert.eq((await get(srv.url, '/..%2f..%2fpackage.json')).status, 403, 'refuses a path that leaves the root');
    await srv.stop();

    srv = await start({ root: ROOT, flags: { DEMO_FLAG: true } });
    assert.eq((await get(srv.url, '/js/config.js')).body, 'const DEMO_FLAG = true;\nconst OTHER = 1;\n', 'overrides the named flag only');
    await srv.stop();

    srv = await start({ root: ROOT, flags: { OTHER: 2 }, flagsFile: '/js/flags.js' });
    assert.eq((await get(srv.url, '/js/config.js')).body, 'const DEMO_FLAG = false;\nconst OTHER = 1;\n', 'leaves the default file alone when the app names another');
    assert.eq((await get(srv.url, '/js/flags.js')).body, 'const OTHER = 2;\n', 'overrides the flag in the file the app names');
    await srv.stop();

    // A relative root works like an absolute one.
    srv = await start({ root: path.relative(process.cwd(), ROOT) });
    assert.eq((await get(srv.url, '/js/config.js')).status, 200, 'serves assets from a relative root');
    await srv.stop();

    // A flag that is not in the file throws inside the request handler, which
    // nothing catches, so the process would die: catch it here to read it.
    const thrown = new Promise((resolve) => process.once('uncaughtException', resolve));
    srv = await start({ root: ROOT, flags: { MISSING: 1 } });
    get(srv.url, '/js/config.js').catch(() => {});
    const err = await thrown;
    assert.eq(err.message, 'flag MISSING not found in /js/config.js', 'a flag that is not there throws, naming it and the file');
    // The request that threw never got an answer, so stop() would wait on it forever.
    console.log('server ok');
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
