// Made-up case for check-helpers.sh. Plain node: the kit's JSX precompile check
// passes on the made-up app, and compiledHtml and loadCompiled behave.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('../lib/assert');
const { precompileApp, loadCompiled, compiledHtml } = require('../lib/precompile');

const APP = path.join(__dirname, '..', 'selftest-lib', 'app');
const run = spawnSync(process.execPath, [path.join(__dirname, '..', 'check-precompile.js'), APP], { encoding: 'utf8' });
assert.ok(run.status === 0, 'check-precompile.js failed on the made-up app:\n' + run.stdout + run.stderr);
assert.contains(run.stdout, 'App.jsx is served compiled', 'the check judged the compiled JSX');

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-precompile-'));
try {
    precompileApp(APP, out);
    const compiled = loadCompiled(out, APP);
    assert.eq([...compiled.scripts], ['js/utils.js', 'js/App.jsx'], 'loadCompiled lists the compiled scripts in page order');
    assert.eq(loadCompiled(out, path.join(APP, 'js')), null, 'a folder built for another root is not used');
    assert.eq(loadCompiled(undefined, APP), null, 'no folder named means nothing compiled');
    const html = compiledHtml(fs.readFileSync(path.join(APP, 'index.html'), 'utf8'));
    assert.ok(!/text\/babel|@babel\/standalone/.test(html), 'compiledHtml drops the Babel tags and library');
    assert.contains(html, '<script src="js/App.jsx?v=1"></script>', 'compiledHtml keeps each script and its query as a plain script');
    const jsx = fs.readFileSync(path.join(out, 'files', 'js/App.jsx'), 'utf8');
    assert.ok(!/<div/.test(jsx) && /createElement/.test(jsx), 'the JSX was compiled to createElement calls');
} finally {
    fs.rmSync(out, { recursive: true, force: true });
}
console.log('precompile ok');
