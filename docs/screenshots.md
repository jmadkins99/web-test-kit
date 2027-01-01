# The screenshot tool

`lib/screens.js` is the core: it walks a list of screens and writes a phone
(390x844, DPR 2, emulating a touch device, so `(pointer: coarse)` matches) and a desktop (1280x900) PNG of each (or only at the sizes a
screen names), `NN-<name>-<size>.png`,
printing every path, and stops the server and Chrome even when a screen
fails. It knows nothing about an app's state. The app keeps a thin
`tests/tools/screens.js` that calls `require('web-test-kit/lib/screens').main(app)`
with its hook:

| Hook | Meaning |
|---|---|
| `start()` | Async; serves the app and returns `{ url, stop() }`, `url` being the page to open. |
| `launch()` | Async; returns a puppeteer browser. |
| `checkPage(page)` | Optional; throws when the page is not safe to seed (gym-tracker refuses a page not on `127.0.0.1`). |
| `seed(page, seed)` | Optional; called on every size, before the first screen, with the screens module's `seed` (`undefined` when it has none), which the kit passes through untouched, so the app decides what an absent seed means (flashcards resets). The kit reloads afterwards. |
| `waitForApp(page)` | Optional; waits until the app has rendered, after each reload. |
| `helpers` | Optional object, handed to a screens module that is a function (with `pause`) and to each screen's `run(page, h)` beside the kit's `pause`, `clickText(page, selector, text)` and `reload()`. |

Run: `node tests/tools/screens.js <out-dir> <screens-module>`. The screens
module exports `{ seed?, screens: [{ name, sizes?, run?(page, h) }] }`, or a
function returning it. Screens run in order on one page per size, so a step
builds on the last. A screen's `sizes` (such as `['phone']`) limits it to those
sizes: at any other size it is skipped, `run` and all, and its number is kept,
so a file's `NN` is the screen's place in the list at every size.
