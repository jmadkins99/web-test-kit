// Check of an app's JSX precompile and the kit server's use of it:
//   node node_modules/web-test-kit/check-precompile.js <app root>
// Plain node, no Chrome: the compiled app is judged by what the server hands
// out. The app root is the folder holding the app's index.html. Needs
// @babel/standalone installed (the app's test dependencies).

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const root = process.argv[2] && path.resolve(process.argv[2]);
if (!root) { console.error('usage: node check-precompile.js <app root>'); process.exit(2); }

let failed = 0;
const ok = (m) => console.log('  ok   - ' + m);
const bad = (m) => { console.log('  FAIL - ' + m); failed = 1; };
const check = (cond, m) => (cond ? ok(m) : bad(m));

function get(url) {
    return new Promise((resolve, reject) => {
        http.get(url, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
        }).on('error', reject);
    });
}

(async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'precompile-check-'));
    try {
        const { precompileApp } = require('./lib/precompile');
        const { start } = require('./lib/server');
        const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
        const srcs = [...html.matchAll(/<script type="text\/babel" src="([^"?]+)/g)].map((m) => m[1]);
        check(srcs.length > 0, `index.html lists its text/babel scripts (${srcs.length})`);

        precompileApp(root, out);
        check(srcs.every((s) => fs.existsSync(path.join(out, 'files', s))), 'every text/babel script was compiled to a file');

        // With no compiled folder named, the server serves the app untouched.
        delete process.env.TEST_COMPILED_DIR;
        let srv = await start({ root });
        let page = (await get(srv.url + '/index.html')).body;
        check(page === html, 'without TEST_COMPILED_DIR index.html is served byte for byte');
        await srv.stop();

        process.env.TEST_COMPILED_DIR = out;
        srv = await start({ root });
        page = (await get(srv.url + '/index.html')).body;
        check(!/text\/babel/.test(page.replace(/<!--[\s\S]*?-->/g, '')), 'compiled index.html has no text/babel script left');
        check(!/@babel\/standalone/.test(page.replace(/<!--[\s\S]*?-->/g, '')), 'compiled index.html no longer loads Babel');
        for (const s of srcs.slice(0, 3)) {
            check(page.includes(`<script src="${s}`), `compiled index.html still loads ${s}, as a plain script`);
        }
        const jsx = srcs.find((s) => s.endsWith('.jsx'));
        if (jsx) {
            const served = await get(srv.url + '/' + jsx + '?v=1');
            const raw = fs.readFileSync(path.join(root, jsx), 'utf8');
            check(served.status === 200 && served.body !== raw && !/\bconst\b/.test(served.body),
                `${jsx} is served compiled (not the source, no const: ES5 as Babel's defaults give)`);
        }
        await srv.stop();

        // Another root is never served from this app's compiled folder.
        const other = fs.mkdtempSync(path.join(os.tmpdir(), 'precompile-other-'));
        fs.writeFileSync(path.join(other, 'index.html'), html);
        srv = await start({ root: other });
        check((await get(srv.url + '/index.html')).body === html, 'a different root is served untouched');
        await srv.stop();
        fs.rmSync(other, { recursive: true, force: true });
    } catch (err) {
        bad('threw: ' + (err && err.stack || err));
    } finally {
        fs.rmSync(out, { recursive: true, force: true });
    }
    process.exit(failed);
})();
