# Training Log
A single-user, offline-first gym log for iPhone. Open the app in Safari, choose Share → Add to Home Screen, enable Open as Web App if offered, and open it from the new icon. Connect the repository there so the installed app has its own local configuration.

[Open Training Log](https://irishnick23.github.io/training-log/) · [Private data repository](https://github.com/irishnick23/training-data)

## Connect
Use owner irishnick23 and repository training-data. Create a fine-grained GitHub personal access token with Only select repositories, select training-data alone and grant Contents read and write. Keep the token in a password manager. Enter it only in the app. The connection check verifies private repository metadata and reported push access. Only a confirmed Contents write proves effective write permission. Repository lets you replace a token or disconnect. Reconnecting to the same repository restores cached work on that device.

## Train
Tap a scheduled workout to preview its prescription. Start workout begins the session and records its start time. The Up next shortcut starts it directly. You may perform it on a different date. Open any exercise, adjust the proposed numbers if needed, then tap Log set. For rep ranges the proposed count is the lower bound. Change exercise applies a substitution to outstanding sets. Complex rounds take one tap. Run intervals can all be recorded afterwards. Open Time and notes to correct actual times. Finish workout saves a partial result when prescribed work is outstanding. History lets you correct the same session.

The Week view opens on the local ISO week. Arrows move by one week and an empty week links to available plans. Pull down from the top of Week or History and release at the prompt to refresh from GitHub. The button at the bottom does the same thing. Opening the app or returning to it also fetches current data. ChatGPT can publish new plans independently by following the private repository's AGENTS.md.

## Automatic progression
A blank load for a 3 × 4–6 or 3 × 8–12 lift follows the same workout and exercise IDs and load convention across consecutive weekly plans. Preview explains the target. Three confirmed working sets at one weight increase it by one step when all reach the top of the prescribed range or higher, decrease it if any falls below the prescribed minimum (unless that would reach zero), and otherwise keep it. A step is 5 lb on a barbell or per dumbbell and 10 lb on a machine.

Finished sessions count lift by lift, even if another exercise was skipped. Missing weeks of training carry the last target forward without repeated increases. Mixed loads, substitutions, incomplete sets and unresolved sync conflicts do not trigger progression. Explicit plan weights take priority. Correcting a result updates future suggestions until the session starts. Targets are calculated from cached plans and results, including offline, and saved with the workout snapshot. The original weekly files stay unchanged.

## Recovery and security
Wait for Saved on this device before closing. Completed results queue for synchronization. Reopen online to retry. For expired credentials use Repository. For conflicts, compare the local and remote JSON before choosing which version to keep. GitHub records each revision. IndexedDB and the offline shell can be evicted. Clearing site data removes the device token and any unsynchronized work. A confirmed remote result can be recovered by reconnecting.

The public Pages deployment has no account server. IndexedDB holds the device token and training cache. Same-origin script, a malicious dependency or a compromised deployment can read them. Other projects on the same GitHub Pages origin share that trust boundary. Treat write access to deployments and same-origin sites as sensitive. Use a repository-scoped expiring token and revoke it in GitHub if compromised. The application sends it only to api.github.com, refuses redirects, renders repository text through React, and uses a restrictive meta CSP. Static builds contain no private repository checkout, credentials, analytics or third-party scripts. The service worker caches only the release's own static files. Browser credential storage provides no native Keychain protection.

## Development and deployment
Use Node 24+, npm ci, and npm run dev. For production-equivalent verification run npm test, npm run build, npx playwright install chromium webkit, and npx playwright test. The browser suite serves dist under a project subpath, injects a simulated GitHub API, cuts the static server connection in offline tests and checks rendered mobile views with axe. Production dependencies are React, React DOM and Zod. Zod generates the published JSON schemas as well as TypeScript types. Run npm run schemas with the private checkout adjacent.

Pages uses GitHub Actions. The workflow on main verifies before deploying dist. Review changes to workflow files, package-lock.json and the service worker before pushing. On iOS the app only retries while active. Physical-device Home Screen storage, safe areas and the system keyboard require an iPhone check.
