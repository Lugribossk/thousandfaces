# Electron and end-to-end test notes

## Cross-origin isolation runs the preload twice
With the COOP/COEP headers from `main.ts`, Chromium runs the preload for the window's initial `about:blank` in one
renderer process, then loads the app page in a new process and runs the preload again about 50 ms later. Both used to
open the database. When the two opens overlapped, the second failed with `database is locked` on its first pragma,
before `busy_timeout` was set. The page then had no `window.sqlite` or `window.secrets` and startup failed. It happened
on roughly one launch in five, for real users too. Main now passes the page's URL to the preload in `--page=`, and the
preload only exposes anything on that page. `busy_timeout` is also the first pragma now. Electron has no option to skip
the initial `about:blank`, and the extra process comes from COOP, so it stays while the headers do.

## Playwright sometimes never finishes `electron.launch`
Now and then, maybe one launch in 50 on Windows, `electron.launch` never resolves while the app itself is fine: the page
has loaded and `/json/list` on its devtools port shows it. This is likely the same process swap happening while
Playwright attaches. It started with COOP/COEP but that is not proven. `launchApp` gives the launch a timeout and retries
once.

## A leftover packaged instance breaks every later launch
The packaged app holds the single instance lock in its data folder next to the exe, which every e2e launch shares. An
instance that is not closed makes every later launch quit at once with exit code 0, which Playwright reports as
`WebSocket error: read ECONNRESET`. `launchApp` closes the app itself when starting fails, since the test's `afterEach`
has no app to close then.

## Diagnosing
The packaged app logs to `target/package/<name>-<platform>-<arch>/data/app.log`, including renderer console output and
preload errors. CI uploads it as the `app-log-<os>` artifact when a build fails.
