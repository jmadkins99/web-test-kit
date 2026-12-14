// Made-up case for check-helpers.sh. Plain node: check-shellcheck.sh passes on
// a clean folder of scripts, fails naming SC2164 on an unguarded cd, and
// leaves node_modules alone. Skips (passes) where shellcheck is not installed,
// as the check does; CI has it.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('../lib/assert');

const CHECK = path.join(__dirname, '..', 'check-shellcheck.sh');
const have = spawnSync('shellcheck', ['--version'], { encoding: 'utf8' });
if (have.error || have.status !== 0) { console.log('shellcheck is not installed here; skipping'); process.exit(0); }

function check(dir) { return spawnSync('bash', [CHECK], { cwd: dir, encoding: 'utf8' }); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-shellcheck-'));
try {
    fs.writeFileSync(path.join(dir, 'ok.sh'), '#!/usr/bin/env bash\ncd "$(dirname "$0")" || exit 1\n');
    fs.mkdirSync(path.join(dir, 'node_modules', 'dep'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'node_modules', 'dep', 'bad.sh'), '#!/usr/bin/env bash\ncd /nonexistent\n');
    let r = check(dir);
    assert.ok(r.status === 0 && /1 scripts clean/.test(r.stdout), 'a clean folder passes, ignoring node_modules:\n' + r.stdout + r.stderr);

    fs.writeFileSync(path.join(dir, 'bad.sh'), '#!/usr/bin/env bash\ncd /nonexistent-planted-dir\n');
    r = check(dir);
    assert.ok(r.status === 1 && r.stdout.includes('SC2164'), 'an unguarded cd fails naming SC2164:\n' + r.stdout + r.stderr);
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}
console.log('shellcheck ok');
