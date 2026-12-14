// Finds a Chrome and starts one the way every test Chrome is started: the
// runner's slot Chromes (slot-chrome.js) and an app's own helpers use the same
// call, so a case run by hand and a case run by the runner see the same browser.

const fs = require('fs');
const puppeteer = require('puppeteer-core');

// puppeteer-core never downloads a browser of its own, so one of these has to
// exist. Set CHROME_PATH to override on an unusual box.
const CHROME_CANDIDATES = [
    process.env.CHROME_PATH,
    // Linux
    '/usr/bin/google-chrome',
    // Playwright's browser cache, which is what CI containers usually ship
    // instead of a system Chrome. A symlink, and statSync follows symlinks.
    '/opt/pw-browsers/chromium',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    // macOS
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    // Windows. Both Program Files variants plus the per-user install, which is
    // where Chrome lands when it is installed without admin rights.
    process.env.ProgramFiles && process.env.ProgramFiles + '\\Google\\Chrome\\Application\\chrome.exe',
    process.env['ProgramFiles(x86)'] && process.env['ProgramFiles(x86)'] + '\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);

function findChrome() {
    for (const p of CHROME_CANDIDATES) {
        try { if (fs.statSync(p)) return p; } catch (_) {}
    }
    throw new Error(
        'No Chrome found. Set CHROME_PATH, or install Chrome. Tried:\n  ' +
        CHROME_CANDIDATES.join('\n  '));
}

// launchChrome(userDataDir, timeZone): one Chrome. Both arguments are optional.
//
// Deliberately no fixed userDataDir. Without one, Puppeteer creates a fresh
// temp profile per launch, so two Chromes never share localStorage. The only
// caller that passes one is slot-chrome.js, with a folder unique to that one
// Chrome so the runner can delete it after force-killing the Chrome. A fixed
// userDataDir (a tempting way to shave launch time) would make parallel runs
// silently nondeterministic rather than failing outright.
//
// timeZone goes into Chrome's environment as TZ, which closes the first-script
// race of a popup that a CDP time zone override cannot win.
function launchChrome(userDataDir, timeZone) {
    return puppeteer.launch({
        ...(userDataDir ? { userDataDir } : {}),
        executablePath: findChrome(),
        headless: 'new',
        env: { ...process.env, ...(timeZone ? { TZ: timeZone } : {}) },
        // --disable-dev-shm-usage: containers default /dev/shm to 64 MB SHARED
        // across every concurrent Chrome, and renderers crash in ways that read
        // as random flakes. Costs nothing outside a container.
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
}

module.exports = { findChrome, launchChrome };
