# Time Catcher

Lost a study slot? Time Catcher shows what slipped, why, and which safe schedule change gets you back on track.

Time Catcher is a static, single-page web application built for students managing assignment deadlines with limited study blocks. It runs entirely in the browser with no backend, no database, no login, and no API key.

## Setup and Running Locally

Requirements:
- Python 3 (or any static HTTP server) to serve ES modules in the browser
- Node.js 20+ to run the automated test suite via `node:test` (zero npm packages required)

Start the app locally from the repository root:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Then open:
- App: `http://127.0.0.1:8000/index.html`
- Browser test runner: `http://127.0.0.1:8000/tests/runner.html`

Run the automated test suite from the terminal:

```sh
npm test
```

## Demo Walkthrough

Select **Try an example** (loaded by default). The demo locks its reference clock to `Demo · Mon, Jan 11, 2027 · 08:00 WIB` so the scenario stays reproducible on any date or device timezone.

| Task | Type | Remaining | Minimum session | Priority | Deadline (WIB) |
| --- | --- | ---: | ---: | --- | --- |
| Report | Flexible | 60 min | 15 min | High | Thu, Jan 14, 17:00 |
| Slides | Flexible | 30 min | 15 min | Medium | Fri, Jan 15, 17:00 |

Steps:
1. Inspect the initial schedule: Slot A (`Wed, Jan 13, 19:00–19:45`) holds Report 45 min, Slot B (`Thu, Jan 14, 15:00–15:30`) holds Report 15 min (`15:00–15:15`) plus 15 min free, Slot C (`Thu, Jan 14, 16:00–16:30`) holds Slides 30 min (automatic), and Slot D (`Fri, Jan 15, 14:00–14:30`) is free.
2. Select **Cancel slot** on Slot A. Report drops 45 min, expands into the 15 min gap in Slot B as one merged session (`15:00–15:30`, `Extended · +15 min`), and reports `45 min lost · 15 min recovered · 30 min still needed.` Slides stays in Slot C.
3. Select **Preview** on **Move Slides to Friday and recover 30 min for Report.** A sticky preview bar shows the option title, `Active schedule unchanged`, `Report 30 → 0 min if applied`, `Slides Slot C → Slot D`, **Hide preview**, and **Apply**. Both Slots C and D display `If applied` labels and the day change (`Thu, Jan 14 → Fri, Jan 15`). The active schedule still shows Report 30 min short until you apply.
4. Select **Apply**. Report becomes 30 min in B and 30 min in C (`0 min short`). Slides moves to D (`0 min short`). Report shortfall across the demo moves `0 → 30 → 0`.
5. Select **Undo** to revert only the last Apply while keeping Slot A cancelled. A second Undo is disabled.
6. Select **Restore slot** on Slot A to reopen Wednesday without restoring old snapshots or stale reservations. After Undo, Report fills 30 min in A (leaving 15 min free); after Apply, B+C and D stay intact and A opens empty.
7. Select **Add availability** at any time to confirm new free time directly without a preview step.
8. Select **Reset demo** to return strictly to the initial demo table without touching **My schedule**.

## Scheduling and Transaction Rules

- **Time representation:** Whole integer epoch minutes with half-open intervals `[start, end)`. Touching intervals are valid; 1-minute overlaps are rejected. Finishing right at a task deadline is valid.
- **Timezone:** All displayed times use English 24-hour formatting in `Asia/Jakarta` (WIB, UTC+07:00), independent of device timezone.
- **Mode isolation:** **Try an example** locks `referenceNow = 2027-01-11T01:00:00Z`. **My schedule** reads the device clock on each operation, floored to the minute, and keeps its tasks, slots, and undo history separate from the demo.
- **Merge before minimum check:** Sessions are sorted by slot and time and iteratively merged only when touching with matching slot, task, allocation type, reservation ID, and allocation status. A sub-minimum fragment is allowed only when it attaches to a compatible valid session (for example, `15 + 5 → 20`). Change labels (`Added`, `Extended`, `Moved`) live in diff output, never in allocation status.
- **Single-move recovery:** For each Flexible task still short after gap-filling, the engine copies the frozen post-fill schedule and tests moving one whole automatic, unlocked session belonging to a task with equal or lower priority into an existing free gap finishing on or before the donor deadline. A candidate is accepted only if target shortfall drops, no other task's shortfall rises, and manual reservations remain identical. Duplicates are removed by canonical final schedule signature, sorted by recovered minutes descending, absolute start-time shift ascending, then stable ID, capped at two options per target.
- **Transactions:** Every successful mutation increments the state version and clears stale cards. **Apply** re-checks mode, version, current reference clock, and re-simulates from live state before committing atomically. **Undo** covers only the latest Apply and is cleared by any edit, slot cancellation, slot restore, confirmed availability addition, or demo reset. Invalid or cancelled forms leave state, version, and Undo untouched.

## Verified Edge Cases

- Slot D full, locked, or past Slides' deadline removes the C to D option while keeping Slides at 0 shortfall and leaving **Add availability** available.
- An isolated 10-minute gap is rejected for a 15-minute minimum session; a 15-minute slot ending exactly at the deadline is accepted. Equal tasks break ties by insertion order.
- A 45-minute **Single session** task is never split across two 30-minute slots. When its reserved slot is cancelled, it is flagged for review without automatic relocation and shows `Reserve one uninterrupted 45-minute slot.`
- Editing a flexible task trims only that task's automatic sessions beyond the new deadline and from the latest session first, releasing tail fragments that fail minimum duration after merge.
- Cards captured before an edit, slot restore, mode switch, or personal clock passing the destination session are rejected with `Your schedule changed. Review the updated options.` and recomputed.
- Timezone test (`tests/t01-timezone.test.mjs`) runs unconditionally under both `TZ=UTC` and `TZ=Asia/Jakarta` on `2027-01-30T12:00:00Z`.

## Known Limits and Non-Goals

- Out of scope for this version: global multi-step optimization, `.ics` import or export, external calendar sync, accounts, and backend storage.
- **My schedule** persists locally in `localStorage` (`time-catcher:personal:v1`, `schemaVersion: 1`) on the current browser and device. If browser storage is blocked or full, the app falls back to in-memory session state and warns you directly in the UI.
- **Demo** mode is never persisted; opening the app in a private window or with an empty personal schedule loads **Try an example**. Returning users with saved personal tasks or slots open directly in **My schedule**.
- Effectiveness evidence is based on deterministic simulation and automated/browser tests. The optional three-student comparative user study (`D11`) was skipped because participants were unavailable during this build window.

## Project Structure

- `index.html`, `css/styles.css` - Semantic single-page shell and responsive light/dark editorial ledger styles
- `js/state.js`, `js/demo.js`, `js/storage.js` - Isolated mode state models, fixed initial demo data, and strictly validated `localStorage` persistence (`schemaVersion: 1`) for **My schedule** with corruption preservation, quota/security error separation, and cross-tab conflict detection
- `js/engine/` - Pure scheduling modules (`time.js`, `validation.js`, `scheduling.js`, `recovery.js`, `transactions.js`) including `normalizeTimeInState`, impact inspection, `computeCapacitySummary`, `editSlot`, `deleteSlot`, and `deleteTask`
- `js/ui/` - DOM rendering (`schedule.js`), hardened dialog validation (`forms.js` with `Log 15m`, `Reopen`, explicit end dates, strict WIB date validation, two-step delete impact, and dirty-draft guards), and English message catalog (`messages.en.js`)
- `tests/` - Shared test harness for both Node (`npm test`, 68 tests) and browser (`tests/runner.html`, 67 tests)
- `evidence/` - Saved test runner output (`evidence/test-results/`) and verified screenshots (`evidence/screenshots/`)

## Credits and Disclosure

- Built with plain HTML, CSS, and standard ES modules (zero runtime dependencies).
- Automated test execution uses Node.js built-in `node:test`.
- Repository verification uses [VerdictGate](https://github.com/raja-yami/verdictgate) `v0.3.5`.
- Development assistance provided by Antigravity (AI coding assistant). All specifications, scheduling rules, and test results are verified locally against `Plan-timecatcher_2_2.md` and `plan-executor.md`.
